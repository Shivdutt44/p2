import axios from "axios";
import dotenv from "dotenv";

dotenv.config();

const SHOP = process.env.SHOP;
const ACCESS_TOKEN = process.env.ACCESS_TOKEN;
const API_VERSION = process.env.API_VERSION;

const client = axios.create({
  baseURL: `https://${SHOP}/admin/api/${API_VERSION}`,
  headers: {
    "X-Shopify-Access-Token": ACCESS_TOKEN,
    "Content-Type": "application/json"
  }
});

async function createProduct(productData) {
  try {
    const response = await client.post("/products.json", {
      product: productData
    });
    console.log("Product created successfully:", response.data.product);
    return response.data.product;
  } catch (error) {
    console.error("Error creating product:", error.response?.data || error.message);
    throw error;
  }
}

// Example product data
const exampleProduct = {
  title: "Custom Product",
  body_html: "<p>This is a custom product created via the Shopify API.</p>",
  vendor: "Custom Vendor",
  product_type: "Custom Type",
  status: "draft"
};

// Run
createProduct(exampleProduct)
  .then(product => console.log("Created product:", product))
  .catch(err => console.error("Failed to create product:", err));