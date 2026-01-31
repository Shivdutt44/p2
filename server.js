import express from "express";
import axios from "axios";
import dotenv from "dotenv";
import cors from "cors";
import http from "http";

dotenv.config();

const app = express();
const DEFAULT_PORT = process.env.PORT || 3001;

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

const SHOP = process.env.SHOP;
const ACCESS_TOKEN = process.env.ACCESS_TOKEN;
const API_VERSION = process.env.API_VERSION || "2024-01";

const client = axios.create({
  baseURL: `https://${SHOP}/admin/api/${API_VERSION}`,
  headers: {
    "X-Shopify-Access-Token": ACCESS_TOKEN,
    "Content-Type": "application/json"
  }
});

app.post("/create-product", async (req, res) => {
  try {
    const productData = req.body;
    
    // Format images for Shopify API
    if (productData.images && Array.isArray(productData.images)) {
      productData.images = productData.images.map(img => ({
        attachment: img.attachment,
        filename: img.filename || `image-${Date.now()}.jpg`,
        alt: img.alt || img.filename
      }));
    }
    
    // Ensure images are properly formatted for Shopify
    if (productData.images && productData.images.length > 0) {
      productData.images = productData.images.map(img => {
        if (typeof img.attachment === 'string') {
          if (!img.attachment.startsWith('data:image/')) {
            return {
              ...img,
              attachment: img.attachment
            };
          }
        }
        return img;
      });
    }
    
    // Handle metafields - filter out empty values
    if (productData.metafields && Array.isArray(productData.metafields)) {
      productData.metafields = productData.metafields
        .filter(metafield => metafield.value && metafield.value.trim() !== '')
        .map(metafield => ({
          key: metafield.key,
          value: metafield.value,
          type: metafield.type,
          namespace: metafield.namespace || 'custom'
        }));
    }

    // Upload profile image to Shopify Files API and get file ID
    let ownerImageFileId = null;
    let ownerImageBase64 = null;
    if (productData.profileImage) {
      try {
        // Store the base64 image directly for metafield
        ownerImageBase64 = productData.profileImage;
        
        // Also upload to Shopify Files API for file reference
        const fileUploadResponse = await client.post("/files.json", {
          file: {
            attachment: productData.profileImage,
            filename: `owner-image-${Date.now()}.jpg`,
            content_type: "image/jpeg"
          }
        });
        
        const uploadedFile = fileUploadResponse.data.file;
        ownerImageFileId = uploadedFile.id;
        
        console.log('Profile image uploaded to Shopify Files. File ID:', ownerImageFileId);
      } catch (fileError) {
        console.error('Error uploading profile image to Shopify Files:', fileError.response?.data || fileError.message);
        // Continue without the file reference if upload fails, but we still have base64
      }
    }

    // Handle user profile data - only add if not already in metafields from client
    if (productData.name || productData.website || productData.twitter || productData.linkedin || productData.businessAddress) {
      if (!productData.metafields) {
        productData.metafields = [];
      }
      
      // Get existing keys from client-side metafields
      const existingKeys = productData.metafields.map(m => m.key);
      
      if (productData.name && !existingKeys.includes('user_names')) {
        productData.metafields.push({
          key: 'user_names',
          value: productData.name,
          type: 'single_line_text_field',
          namespace: 'custom'
        });
      }
      if (productData.website && !existingKeys.includes('website')) {
        productData.metafields.push({
          key: 'website',
          value: productData.website,
          type: 'url',
          namespace: 'custom'
        });
      }
      if (productData.facebook && !existingKeys.includes('facebook')) {
        productData.metafields.push({
          key: 'facebook',
          value: productData.facebook,
          type: 'url',
          namespace: 'custom'
        });
      }
      if (productData.twitter && !existingKeys.includes('twitter')) {
        productData.metafields.push({
          key: 'twitter',
          value: productData.twitter,
          type: 'url',
          namespace: 'custom'
        });
      }
      if (productData.instagram && !existingKeys.includes('instagram')) {
        productData.metafields.push({
          key: 'instagram',
          value: productData.instagram,
          type: 'url',
          namespace: 'custom'
        });
      }
      if (productData.linkedin && !existingKeys.includes('linkedin')) {
        productData.metafields.push({
          key: 'linkedin',
          value: productData.linkedin,
          type: 'url',
          namespace: 'custom'
        });
      }
      if (productData.businessAddress && !existingKeys.includes('full_address')) {
        productData.metafields.push({
          key: 'full_address',
          value: productData.businessAddress,
          type: 'multi_line_text_field',
          namespace: 'custom'
        });
      }
    }

    console.log('Creating product with data:', JSON.stringify(productData, null, 2));

    // Create product first (without file_reference metafields)
    const response = await client.post("/products.json", {
      product: productData
    });
    
    const createdProduct = response.data.product;
    console.log('Product created successfully. Product ID:', createdProduct.id);
    
    // Now add the owner_image metafield to the created product
    if (ownerImageFileId || ownerImageBase64) {
      try {
        // Try file_reference type first (for Shopify Files API)
        if (ownerImageFileId) {
          const metafieldResponse = await client.post(`/products/${createdProduct.id}/metafields.json`, {
            metafield: {
              key: 'owner_image',
              value: ownerImageFileId.toString(),
              type: 'file_reference',
              namespace: 'custom'
            }
          });
          console.log('Owner image metafield added successfully (file_reference):', metafieldResponse.data.metafield);
        }
        // Fallback: Use single_line_text_field with base64 data
        else if (ownerImageBase64) {
          const metafieldResponse = await client.post(`/products/${createdProduct.id}/metafields.json`, {
            metafield: {
              key: 'owner_image',
              value: ownerImageBase64,
              type: 'single_line_text_field',
              namespace: 'custom'
            }
          });
          console.log('Owner image metafield added successfully (base64):', metafieldResponse.data.metafield);
        }
      } catch (metafieldError) {
        console.error('Error adding owner_image metafield:', metafieldError.response?.data || metafieldError.message);
        // Don't fail the whole request if metafield fails
      }
    }
    
    res.json(createdProduct);
  } catch (error) {
    // Detailed error analysis
    let errorReason = "Unknown error";
    let errorSource = "Unknown";
    let errorDetails = {};

    if (error.response) {
      // Server responded with error status
      errorSource = "Shopify API Server";
      errorDetails = error.response.data || {};
      
      if (error.response.status === 422) {
        errorReason = "Validation Error - The product data you provided doesn't meet Shopify's requirements";
      } else if (error.response.status === 401) {
        errorReason = "Authentication Failed - Invalid or expired access token";
      } else if (error.response.status === 403) {
        errorReason = "Permission Denied - Your Shopify account doesn't have permission to create products";
      } else if (error.response.status === 404) {
        errorReason = "Resource Not Found - The Shopify API endpoint doesn't exist";
      } else if (error.response.status === 429) {
        errorReason = "Rate Limit Exceeded - Too many requests to Shopify API";
      } else if (error.response.status >= 500) {
        errorReason = "Shopify Server Error - Shopify's servers encountered an error";
      } else {
        errorReason = `API returned HTTP ${error.response.status} status`;
      }
    } else if (error.request) {
      // Request was made but no response received
      errorSource = "Network/Connection";
      if (error.code === 'ECONNREFUSED') {
        errorReason = "Connection Refused - Shopify server is not reachable";
      } else if (error.code === 'ETIMEDOUT' || error.code === 'ECONNABORTED') {
        errorReason = "Connection Timeout - Shopify server took too long to respond";
      } else if (error.code === 'ENOTFOUND') {
        errorReason = "DNS Error - Could not resolve Shopify domain name";
      } else {
        errorReason = "Network Error - Could not connect to Shopify API";
      }
    } else if (error.message) {
      // Error in setting up the request
      errorSource = "Client/Request Setup";
      if (error.message.includes('timeout')) {
        errorReason = "Request Timeout - The request took too long to complete";
      } else if (error.message.includes('canceled') || error.message.includes('aborted')) {
        errorReason = "Request Canceled - The request was canceled";
      } else {
        errorReason = `Request Setup Error: ${error.message}`;
      }
    }

    console.error(`[ERROR SOURCE: ${errorSource}]`);
    console.error(`[ERROR REASON: ${errorReason}]`);
    console.error("[ERROR DETAILS:]", errorDetails);
    
    // Return detailed error response
    if (error.response) {
      res.status(error.response.status || 422).json({ 
        error: errorReason,
        errorSource: errorSource,
        errorDetails: errorDetails,
        httpStatus: error.response.status,
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(500).json({ 
        error: errorReason,
        errorSource: errorSource,
        errorDetails: { message: error.message, code: error.code },
        timestamp: new Date().toISOString()
      });
    }
  }
});

app.get("/products", async (req, res) => {
  try {
    const response = await client.get("/products.json?limit=250");
    res.json(response.data.products);
  } catch (error) {
    // Detailed error analysis
    let errorReason = "Unknown error";
    let errorSource = "Unknown";
    let errorDetails = {};

    if (error.response) {
      errorSource = "Shopify API Server";
      errorDetails = error.response.data || {};
      
      if (error.response.status === 401) {
        errorReason = "Authentication Failed - Invalid or expired access token";
      } else if (error.response.status === 403) {
        errorReason = "Permission Denied - No permission to view products";
      } else if (error.response.status === 404) {
        errorReason = "Resource Not Found - Products endpoint doesn't exist";
      } else if (error.response.status === 429) {
        errorReason = "Rate Limit Exceeded - Too many requests";
      } else if (error.response.status >= 500) {
        errorReason = "Shopify Server Error";
      } else {
        errorReason = `API returned HTTP ${error.response.status}`;
      }
    } else if (error.request) {
      errorSource = "Network/Connection";
      if (error.code === 'ECONNREFUSED') {
        errorReason = "Connection Refused - Shopify server not reachable";
      } else if (error.code === 'ETIMEDOUT') {
        errorReason = "Connection Timeout";
      } else {
        errorReason = "Network Error - Could not connect to Shopify API";
      }
    } else {
      errorSource = "Client/Request Setup";
      errorReason = error.message || "Unknown error";
    }

    console.error(`[ERROR SOURCE: ${errorSource}]`);
    console.error(`[ERROR REASON: ${errorReason}]`);
    
    res.status(error.response?.status || 500).json({ 
      error: errorReason,
      errorSource: errorSource,
      errorDetails: errorDetails,
      timestamp: new Date().toISOString()
    });
  }
});

app.get("/health", (req, res) => {
  res.json({ status: "OK", message: "Server is running" });
});

// ===========================================
// CUSTOMERS API ENDPOINT
// ===========================================
app.post("/create-customer", async (req, res) => {
  try {
    const customerData = req.body;
    
    // Validate required fields
    const validationErrors = [];
    if (!customerData.first_name || customerData.first_name.trim() === '') {
      validationErrors.push('first_name is required');
    }
    if (!customerData.email || customerData.email.trim() === '') {
      validationErrors.push('email is required');
    }
    if (!customerData.phone || customerData.phone.trim() === '') {
      validationErrors.push('phone is required');
    }
    
    if (validationErrors.length > 0) {
      return res.status(422).json({
        error: 'Validation Error',
        errorSource: 'Client Validation',
        errorDetails: { missing_fields: validationErrors },
        timestamp: new Date().toISOString()
      });
    }
    
    // Format customer data for Shopify API
    const formattedCustomer = {
      first_name: customerData.first_name,
      last_name: customerData.last_name || '',
      email: customerData.email,
      phone: customerData.phone,
      verified_email: true,
      accepts_marketing: customerData.accepts_marketing || false,
      addresses: [{
        address1: customerData.address || '',
        city: customerData.city || '',
        province: customerData.state || '',
        country: customerData.country || '',
        zip: customerData.postalCode || '',
        first_name: customerData.first_name,
        last_name: customerData.last_name || '',
        phone: customerData.phone
      }],
      send_email_invite: false,
      send_welcome_invite: false
    };
    
    console.log('Creating customer with data:', JSON.stringify(formattedCustomer, null, 2));
    
    // Create customer via Shopify API
    const response = await client.post("/customers.json", {
      customer: formattedCustomer
    });
    
    const createdCustomer = response.data.customer;
    console.log('Customer created successfully. Customer ID:', createdCustomer.id);
    
    res.json({
      success: true,
      customer: createdCustomer,
      message: 'Customer created successfully'
    });
  } catch (error) {
    // Detailed error analysis
    let errorReason = "Unknown error";
    let errorSource = "Unknown";
    let errorDetails = {};

    if (error.response) {
      errorSource = "Shopify API Server";
      errorDetails = error.response.data || {};
      
      if (error.response.status === 422) {
        errorReason = "Validation Error - Customer data doesn't meet Shopify's requirements";
      } else if (error.response.status === 401) {
        errorReason = "Authentication Failed - Invalid or expired access token";
      } else if (error.response.status === 403) {
        errorReason = "Permission Denied - No permission to create customers";
      } else if (error.response.status === 404) {
        errorReason = "Resource Not Found - Customers endpoint doesn't exist";
      } else if (error.response.status === 429) {
        errorReason = "Rate Limit Exceeded - Too many requests";
      } else if (error.response.status >= 500) {
        errorReason = "Shopify Server Error";
      } else {
        errorReason = `API returned HTTP ${error.response.status}`;
      }
    } else if (error.request) {
      errorSource = "Network/Connection";
      if (error.code === 'ECONNREFUSED') {
        errorReason = "Connection Refused - Shopify server not reachable";
      } else if (error.code === 'ETIMEDOUT') {
        errorReason = "Connection Timeout";
      } else {
        errorReason = "Network Error - Could not connect to Shopify API";
      }
    } else {
      errorSource = "Client/Request Setup";
      errorReason = error.message || "Unknown error";
    }

    console.error(`[CUSTOMER ERROR SOURCE: ${errorSource}]`);
    console.error(`[CUSTOMER ERROR REASON: ${errorReason}]`);
    console.error("[CUSTOMER ERROR DETAILS:]", errorDetails);
    
    if (error.response) {
      res.status(error.response.status || 422).json({
        error: errorReason,
        errorSource: errorSource,
        errorDetails: errorDetails,
        httpStatus: error.response.status,
        timestamp: new Date().toISOString()
      });
    } else {
      res.status(500).json({
        error: errorReason,
        errorSource: errorSource,
        errorDetails: { message: error.message, code: error.code },
        timestamp: new Date().toISOString()
      });
    }
  }
});

const startServer = (port) => {
  const server = http.createServer(app);

  server.listen(port, () => {
    console.log(`Server running at http://localhost:${port}`);
  });

  server.on("error", (err) => {
    if (err.code === "EADDRINUSE") {
      console.warn(`Port ${port} in use. Trying ${port + 1}...`);
      startServer(port + 1);
    } else {
      console.error("Server error:", err);
      process.exit(1);
    }
  });
};

startServer(Number(DEFAULT_PORT));
