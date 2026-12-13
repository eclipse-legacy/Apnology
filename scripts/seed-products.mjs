import { FieldValue } from "firebase-admin/firestore";
import { getScriptDb } from "./firebase-admin.mjs";

const seedProducts = [
  {
    name: "Arc Table Lamp",
    category: "Home",
    description: "A soft glow for slow evenings and thoughtful corners.",
    price: 2850,
    stock: 18,
  },
  {
    name: "Everyday Canvas Tote",
    category: "Accessories",
    description: "A sturdy cotton carryall for the everyday.",
    price: 1250,
    stock: 35,
  },
  {
    name: "Morning Pour-over Set",
    category: "Kitchen",
    description: "A simple ritual for a better cup, every single day.",
    price: 1950,
    stock: 12,
  },
  {
    name: "Modular Desk Tray",
    category: "Workspace",
    description: "Bring a little calm to the place where ideas happen.",
    price: 1650,
    stock: 20,
  },
  {
    name: "Washed Linen Throw",
    category: "Home",
    description: "Easy, airy texture for the sofa, bed, or a quiet day.",
    price: 3200,
    stock: 8,
  },
  {
    name: "Daytrip Bottle",
    category: "Accessories",
    description: "Keep your daily water close, wherever the day goes.",
    price: 1450,
    stock: 25,
  },
];

try {
  const db = getScriptDb();
  const existing = await db.collection("products").limit(1).get();
  if (!existing.empty) {
    throw new Error("Products collection is not empty. Refusing to overwrite the catalog.");
  }

  const batch = db.batch();
  const now = FieldValue.serverTimestamp();
  for (const product of seedProducts) {
    const ref = db.collection("products").doc();
    const slug = product.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    batch.create(ref, {
      ...product,
      slug,
      searchKey: product.name.toLowerCase(),
      imageUrls: [],
      isActive: true,
      createdAt: now,
      updatedAt: now,
    });
  }
  await batch.commit();
  console.log(`Created ${seedProducts.length} starter catalog products.`);
} catch (error) {
  console.error("Could not seed products:", error.message);
  process.exitCode = 1;
}
