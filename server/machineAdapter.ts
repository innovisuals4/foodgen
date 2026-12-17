import net from 'net';

/**
 * Physical FoodGen Machine Hardware Integration Adapter
 * ----------------------------------------------------
 * Supported hardware operations exposed by the FoodGen countertop unit:
 *   1. Read top-mounted transparent spice/oil container telemetry
 *   2. Preheat induction heating base (40°C - 220°C)
 *   3. Automated spice & liquid dispensing from top carousel
 *   4. Motorized stirring arm speed & duration control
 *   5. Emergency / manual cooking cycle stop
 *
 * IMPORTANT:
 * This adapter NEVER fabricates a live hardware connection or fakes telemetry.
 * To connect a physical machine, configure FOODGEN_MACHINE_API_URL (and
 * FOODGEN_MACHINE_API_TOKEN) in server secrets, or pair a valid HTTPS machine
 * gateway endpoint via POST /api/machine/pair.
 */

export interface MachineCommandStep {
  operation: 'preheat_induction' | 'dispense_spice' | 'stir_arm' | 'simmer_hold' | 'manual_add_prompt';
  label: string;
  targetTempC?: number;
  durationSeconds?: number;
  stirSpeedRpm?: number;
  spiceSlot?: string;
}

export interface MachineStatusResponse {
  configured: boolean;
  connected: boolean;
  state: 'unconfigured' | 'unreachable' | 'ready' | 'cooking' | 'error';
  deviceSerial: string | null;
  endpointConfigured: boolean;
  supportedOperations: string[];
  message: string;
  telemetry: {
    inductionTempC: number;
    stirArmRpm: number;
    activeStep: string;
    containerSlotsDetected: number;
  } | null;
}

export function validateMachineEndpointUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Machine bridge URL must be a valid URL.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http:// or https:// machine bridge endpoints are supported.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host === '169.254.169.254' ||
    host.endsWith('.internal')
  ) {
    throw new Error('Loopback and cloud metadata hostnames are not permitted for machine bridge URLs.');
  }

  if (net.isIP(host)) {
    const parts = host.split('.').map(Number);
    if (
      parts[0] === 10 ||
      (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) ||
      (parts[0] === 192 && parts[1] === 168) ||
      (parts[0] === 169 && parts[1] === 254)
    ) {
      throw new Error('Private network IP addresses are not permitted for remote cloud machine bridge URLs.');
    }
  }

  return parsed;
}

export class FoodGenMachineAdapter {
  private readonly supportedOperations = [
    'preheat_induction',
    'dispense_spice',
    'stir_arm',
    'simmer_hold',
  ];

  resolveEndpoint(userEndpoint?: string | null): string | null {
    const envUrl = process.env.FOODGEN_MACHINE_API_URL?.trim();
    if (envUrl) return envUrl;
    if (userEndpoint && userEndpoint.trim()) return userEndpoint.trim();
    return null;
  }

  async getStatus(pairing: { device_serial: string; endpoint_url: string | null } | null): Promise<MachineStatusResponse> {
    const endpoint = this.resolveEndpoint(pairing?.endpoint_url);
    const deviceSerial = pairing?.device_serial ?? null;

    if (!endpoint) {
      return {
        configured: false,
        connected: false,
        state: 'unconfigured',
        deviceSerial,
        endpointConfigured: false,
        supportedOperations: this.supportedOperations,
        message: pairing
          ? `Machine serial ${pairing.device_serial} is registered to your account, but no physical hardware bridge URL (FOODGEN_MACHINE_API_URL) is connected.`
          : 'No physical FoodGen machine bridge is connected. Register your machine serial or configure FOODGEN_MACHINE_API_URL on the server.',
        telemetry: null,
      };
    }

    try {
      const target = new URL('/v1/machine/status', validateMachineEndpointUrl(endpoint));
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (process.env.FOODGEN_MACHINE_API_TOKEN) {
        headers.Authorization = `Bearer ${process.env.FOODGEN_MACHINE_API_TOKEN}`;
      }

      const response = await fetch(target.toString(), {
        method: 'GET',
        headers,
        signal: AbortSignal.timeout(4000),
      });

      if (!response.ok) {
        return {
          configured: true,
          connected: false,
          state: 'unreachable',
          deviceSerial,
          endpointConfigured: true,
          supportedOperations: this.supportedOperations,
          message: `Hardware bridge responded with HTTP ${response.status}. Verify machine power and bridge credentials.`,
          telemetry: null,
        };
      }

      const data = (await response.json()) as Partial<MachineStatusResponse>;
      return {
        configured: true,
        connected: true,
        state: data.state === 'cooking' ? 'cooking' : 'ready',
        deviceSerial: data.deviceSerial ?? deviceSerial,
        endpointConfigured: true,
        supportedOperations: this.supportedOperations,
        message: 'Physical FoodGen machine bridge connected.',
        telemetry: data.telemetry ?? null,
      };
    } catch (err) {
      return {
        configured: true,
        connected: false,
        state: 'unreachable',
        deviceSerial,
        endpointConfigured: true,
        supportedOperations: this.supportedOperations,
        message: `Unable to reach configured FoodGen hardware bridge: ${err instanceof Error ? err.message : 'connection timeout'}.`,
        telemetry: null,
      };
    }
  }

  async dispatchCookingProgram(
    pairing: { device_serial: string; endpoint_url: string | null } | null,
    payload: {
      recipeTitle: string;
      steps: MachineCommandStep[];
    }
  ): Promise<{ dispatched: boolean; statusCode: number; message: string; jobId?: string }> {
    const endpoint = this.resolveEndpoint(pairing?.endpoint_url);
    if (!endpoint) {
      return {
        dispatched: false,
        statusCode: 503,
        message:
          'Physical FoodGen machine is not connected. Configure FOODGEN_MACHINE_API_URL on the server or pair an active FoodGen hardware gateway to execute automated cooking steps.',
      };
    }

    try {
      const target = new URL('/v1/machine/cook', validateMachineEndpointUrl(endpoint));
      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      };
      if (process.env.FOODGEN_MACHINE_API_TOKEN) {
        headers.Authorization = `Bearer ${process.env.FOODGEN_MACHINE_API_TOKEN}`;
      }

      const response = await fetch(target.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          deviceSerial: pairing?.device_serial ?? 'ENV_DEFAULT',
          recipeTitle: payload.recipeTitle,
          steps: payload.steps.filter((s) => s.operation !== 'manual_add_prompt'),
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        const text = await response.text();
        return {
          dispatched: false,
          statusCode: response.status,
          message: `Machine hardware bridge rejected command (${response.status}): ${text || 'Unknown error'}`,
        };
      }

      const result = (await response.json()) as { jobId?: string; message?: string };
      return {
        dispatched: true,
        statusCode: 200,
        jobId: result.jobId,
        message: result.message || 'Cooking program accepted by FoodGen hardware controller.',
      };
    } catch (err) {
      return {
        dispatched: false,
        statusCode: 502,
        message: `Failed to communicate with FoodGen machine bridge: ${err instanceof Error ? err.message : 'network error'}`,
      };
    }
  }

  async stopCookingProgram(
    pairing: { device_serial: string; endpoint_url: string | null } | null
  ): Promise<{ stopped: boolean; statusCode: number; message: string }> {
    const endpoint = this.resolveEndpoint(pairing?.endpoint_url);
    if (!endpoint) {
      return {
        stopped: false,
        statusCode: 503,
        message: 'Physical FoodGen machine bridge is not connected.',
      };
    }

    try {
      const target = new URL('/v1/machine/stop', validateMachineEndpointUrl(endpoint));
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (process.env.FOODGEN_MACHINE_API_TOKEN) {
        headers.Authorization = `Bearer ${process.env.FOODGEN_MACHINE_API_TOKEN}`;
      }
      const response = await fetch(target.toString(), {
        method: 'POST',
        headers,
        body: JSON.stringify({ deviceSerial: pairing?.device_serial ?? 'ENV_DEFAULT' }),
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) {
        return {
          stopped: false,
          statusCode: response.status,
          message: `Machine bridge returned HTTP ${response.status} on stop command.`,
        };
      }
      return {
        stopped: true,
        statusCode: 200,
        message: 'Stop signal sent to FoodGen machine controller.',
      };
    } catch (err) {
      return {
        stopped: false,
        statusCode: 502,
        message: `Unable to reach machine bridge: ${err instanceof Error ? err.message : 'network error'}`,
      };
    }
  }
}

export const machineAdapter = new FoodGenMachineAdapter();
