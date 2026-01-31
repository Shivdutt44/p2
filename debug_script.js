import axios from "axios";
import dotenv from "dotenv";
import fs from "fs";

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

async function fetchAllProducts() {
  let products = [];
  let url = "/products.json?limit=250";

  while (url) {
    console.log(`Fetching URL: ${url}`); // Log the URL being fetched
    const response = await client.get(url);
    products = products.concat(response.data.products);

    // Pagination handling
    const linkHeader = response.headers.link;
    console.log(`Link Header: ${linkHeader}`); // Log the link header
    if (linkHeader && linkHeader.includes('rel="next"')) {
      const nextLinkMatch = linkHeader.match(/<([^>]+)>;\s*rel="next"/);
      if (nextLinkMatch) {
        const nextLink = nextLinkMatch[1];
        url = nextLink.replace(`https://${SHOP}/admin/api/${API_VERSION}`, "");
        console.log(`Next URL: ${url}`); // Log the next URL
      } else {
        console.log("Next link not found in the expected format.");
        url = null;
      }
    } else {
      url = null;
    }
  }

  console.log(`Total products fetched: ${products.length}`);
  return products;
}

// Run
fetchAllProducts()
  .then(products => {
    console.log(products);
    // Save products to a JSON file for the frontend
    fs.writeFileSync('products.json', JSON.stringify(products, null, 2));
  })
  .catch(err => console.error(err.response?.data || err.message));