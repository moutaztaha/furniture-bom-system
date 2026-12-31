const axios = require('axios');

async function debugEdgeBanding() {
  try {
    console.log('Testing edge banding materials endpoint...');
    const response = await axios.get('http://localhost:3003/api/edge-banding/materials');
    console.log('Response status:', response.status);
    console.log('Response data type:', typeof response.data);
    console.log('Response data:', JSON.stringify(response.data, null, 2));
  } catch (error) {
    console.error('Error:', error.response?.data || error.message);
  }
}

debugEdgeBanding();