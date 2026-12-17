import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const dataDir = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, { recursive: true });
}

const dbPath = path.join(dataDir, 'foodgen.db');
export const db = new Database(dbPath);

db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS subscriptions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL UNIQUE,
    plan_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'inactive',
    current_period_start TEXT,
    current_period_end TEXT,
    cancel_at_period_end INTEGER NOT NULL DEFAULT 0,
    razorpay_order_id TEXT,
    razorpay_payment_id TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS payment_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    plan_id TEXT NOT NULL,
    amount_paise INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    razorpay_order_id TEXT NOT NULL UNIQUE,
    razorpay_payment_id TEXT,
    status TEXT NOT NULL DEFAULT 'created',
    method TEXT,
    failure_reason TEXT,
    receipt_number TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS pantry_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    quantity TEXT NOT NULL,
    location TEXT NOT NULL,
    available INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS cooking_sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    recipe_title TEXT NOT NULL,
    recipe_json TEXT NOT NULL,
    missing_ingredients_json TEXT NOT NULL,
    confirmed_additions_json TEXT NOT NULL DEFAULT '[]',
    status TEXT NOT NULL DEFAULT 'awaiting_ingredients',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS machine_pairings (
    user_id INTEGER PRIMARY KEY,
    device_serial TEXT NOT NULL,
    endpoint_url TEXT,
    paired_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS store_products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price_paise INTEGER NOT NULL,
    stock_count INTEGER NOT NULL DEFAULT 0,
    image_url TEXT NOT NULL,
    specs TEXT NOT NULL,
    description TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS store_orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    items_json TEXT NOT NULL,
    total_paise INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    shipping_name TEXT NOT NULL,
    shipping_phone TEXT NOT NULL,
    shipping_address TEXT NOT NULL,
    shipping_postal_code TEXT NOT NULL,
    payment_order_id TEXT NOT NULL UNIQUE,
    payment_id TEXT,
    payment_method TEXT,
    status TEXT NOT NULL DEFAULT 'created',
    failure_reason TEXT,
    receipt_number TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );
`);

export interface StoreProductRow {
  id: number;
  slug: string;
  name: string;
  category: string;
  price_paise: number;
  stock_count: number;
  image_url: string;
  specs: string;
  description: string;
  created_at: string;
}

export interface StoreOrderRow {
  id: number;
  user_id: number;
  items_json: string;
  total_paise: number;
  currency: string;
  shipping_name: string;
  shipping_phone: string;
  shipping_address: string;
  shipping_postal_code: string;
  payment_order_id: string;
  payment_id: string | null;
  payment_method: string | null;
  status: 'created' | 'pending' | 'paid' | 'failed' | 'cancelled';
  failure_reason: string | null;
  receipt_number: string;
  created_at: string;
  updated_at: string;
}

export function seedStoreCatalog(): void {
  const count = db.prepare('SELECT COUNT(*) as count FROM store_products').get() as { count: number };
  if (count.count > 0) return;

  const insert = db.prepare(
    `INSERT INTO store_products (slug, name, category, price_paise, stock_count, image_url, specs, description)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );

  const products: Array<[string, string, string, number, number, string, string, string]> = [
    [
      'foodgen-mark-i',
      'FOODGEN Mark I',
      'AI Chef Machine',
      4999000,
      18,
      '/assets/aistudio/WhatsApp_Image_2026-12-17_at_8.03.02_PM_641f6dae.jpeg',
      '180°C Induction · 8-Slot Spice Carousel · Vertical Touchscreen',
      'The flagship FOODGEN Mark I personal AI chef machine in brushed stainless steel, matte black, and gold details with automated stirring, spice dispensing, and integrated touchscreen control.',
    ],
    [
      'foodgen-mark-i-canister-set',
      'Mark I Spice & Oil Canister Set',
      'Machine Module',
      449000,
      34,
      '/assets/frames/closeup_containers.jpg',
      '8 Transparent Canisters · Automated Metered Seal',
      'Spare top-mounted transparent ingredient and spice canister rack engineered exclusively for the FOODGEN Mark I dispensing housing.',
    ],
    [
      'foodgen-mark-i-induction-pot-kit',
      'Mark I Induction Pot & Stirrer Kit',
      'Machine Module',
      699000,
      24,
      '/assets/frames/closeup_mechanism.jpg',
      'Stainless-Steel Pot · Gold-Accent Motorized Stirrer',
      'Secondary stainless-steel induction cooking vessel and overhead stirring assembly built for back-to-back FOODGEN Mark I meal preparation.',
    ],
  ];

  const tx = db.transaction(() => {
    for (const p of products) {
      insert.run(...p);
    }
  });
  tx();
}

seedStoreCatalog();

export interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  created_at: string;
}

export interface SubscriptionRow {
  id: number;
  user_id: number;
  plan_id: 'monthly' | 'annual';
  status: 'inactive' | 'active' | 'cancelled' | 'past_due';
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: number;
  razorpay_order_id: string | null;
  razorpay_payment_id: string | null;
  updated_at: string;
}

export interface PaymentOrderRow {
  id: number;
  user_id: number;
  plan_id: 'monthly' | 'annual';
  amount_paise: number;
  currency: string;
  razorpay_order_id: string;
  razorpay_payment_id: string | null;
  status: 'created' | 'pending' | 'paid' | 'failed' | 'cancelled';
  method: string | null;
  failure_reason: string | null;
  receipt_number: string;
  created_at: string;
  updated_at: string;
}

export interface PantryItemRow {
  id: number;
  user_id: number;
  name: string;
  category: 'produce' | 'spice' | 'dairy' | 'grain' | 'liquid';
  quantity: string;
  location: 'spice_carousel' | 'prep_container' | 'pantry';
  available: number;
  updated_at: string;
}

export function seedDefaultPantryForUser(userId: number): void {
  const count = db.prepare('SELECT COUNT(*) as count FROM pantry_items WHERE user_id = ?').get(userId) as { count: number };
  if (count.count > 0) return;

  const insert = db.prepare(
    'INSERT INTO pantry_items (user_id, name, category, quantity, location, available) VALUES (?, ?, ?, ?, ?, ?)'
  );

  const starterItems: Array<[string, PantryItemRow['category'], string, PantryItemRow['location'], number]> = [
    ['Olive Oil', 'liquid', '220 ml', 'spice_carousel', 1],
    ['Sea Salt', 'spice', '140 g', 'spice_carousel', 1],
    ['Crushed Black Pepper', 'spice', '85 g', 'spice_carousel', 1],
    ['Paprika', 'spice', '70 g', 'spice_carousel', 1],
    ['Turmeric Powder', 'spice', '90 g', 'spice_carousel', 1],
    ['Penne Pasta', 'grain', '400 g', 'prep_container', 1],
    ['Garlic Cloves', 'produce', '35 g', 'prep_container', 1],
    ['Heavy Cream', 'dairy', '250 ml', 'pantry', 0],
    ['Parmesan Cheese', 'dairy', '120 g', 'pantry', 0],
    ['Fresh Parsley', 'produce', '25 g', 'pantry', 0],
  ];

  const tx = db.transaction(() => {
    for (const item of starterItems) {
      insert.run(userId, ...item);
    }
  });
  tx();
}
