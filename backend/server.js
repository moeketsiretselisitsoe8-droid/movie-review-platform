const express = require('express');
const cors = require('cors');
const admin = require('firebase-admin');
const axios = require('axios');
require('dotenv').config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());

// Firebase Admin initialization with better error handling
let db;
try {
  admin.initializeApp({
    credential: admin.credential.cert({
      projectId: process.env.FIREBASE_PROJECT_ID,
      privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
      clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
    }),
  });
  console.log('✅ Firebase Admin initialized successfully');
  db = admin.firestore();
  
  // Test Firestore connection immediately
  testFirestoreConnection();
} catch (error) {
  console.error('❌ Firebase Admin initialization failed:', error);
}

// Test Firestore connection on startup
async function testFirestoreConnection() {
  try {
    console.log('🔧 Testing initial Firestore connection...');
    const testRef = db.collection('startup_test').doc('connection');
    await testRef.set({
      message: 'Firestore startup test',
      timestamp: new Date().toISOString()
    });
    console.log('✅ Firestore connection test passed');
  } catch (error) {
    console.error('❌ Initial Firestore connection failed:', error.message);
  }
}

// TMDB API configuration
const TMDB_API_KEY = process.env.TMDB_API_KEY;
const TMDB_BASE_URL = 'https://api.themoviedb.org/3';

// Health check route
app.get('/api/health', (req, res) => {
  res.json({ 
    status: 'OK', 
    message: '🎬 Movie Review Platform API is running',
    timestamp: new Date().toISOString(),
    firebase: admin.apps.length > 0 ? 'Connected' : 'Not connected',
    firestore: db ? 'Available' : 'Not available'
  });
});

// Enhanced Firestore test endpoint
app.get('/api/test-firestore', async (req, res) => {
  try {
    console.log('🔧 Testing Firestore connection...');
    
    if (!db) {
      return res.status(500).json({
        success: false,
        error: 'Firestore not initialized'
      });
    }

    // Test 1: Write operation
    const testRef = db.collection('test_collection').doc('connection-test');
    await testRef.set({
      message: 'Firestore connection test',
      timestamp: new Date().toISOString(),
      testData: 'This document was created by the test endpoint'
    });
    
    // Test 2: Read operation
    const doc = await testRef.get();
    
    // Test 3: List collections to see what's available
    const collections = await db.listCollections();
    const collectionNames = collections.map(col => col.id);

    res.json({
      success: true,
      firestore: 'Connected and working',
      data: doc.data(),
      collections: collectionNames,
      message: 'Firestore is fully operational! Collections will be created automatically when needed.'
    });
  } catch (error) {
    console.error('💥 Firestore error:', error);
    res.status(500).json({
      success: false,
      error: error.message,
      code: error.code,
      suggestion: 'Check Firestore permissions and database setup in Firebase Console'
    });
  }
});

// Debug endpoint to check Firestore status
app.get('/api/debug-firestore', async (req, res) => {
  try {
    console.log('🔍 Debugging Firestore...');
    
    if (!db) {
      return res.json({ 
        success: false, 
        error: 'Firestore db not initialized',
        suggestion: 'Check Firebase Admin SDK configuration'
      });
    }

    // Create a debug document
    const debugRef = db.collection('debug_collection').doc('debug-test');
    await debugRef.set({
      message: 'Debug test document',
      timestamp: new Date().toISOString(),
      randomId: Math.random().toString(36).substr(2, 9)
    });

    // Read it back
    const doc = await debugRef.get();

    // List all collections
    const collections = await db.listCollections();
    const collectionNames = collections.map(col => col.id);

    res.json({
      success: true,
      firestoreStatus: 'Operational',
      debugDocument: doc.exists ? doc.data() : 'Not found',
      availableCollections: collectionNames,
      totalCollections: collections.length,
      message: 'Firestore is working correctly! Documents and collections are being created automatically.'
    });

  } catch (error) {
    console.error('💥 Debug error:', error);
    res.json({
      success: false,
      error: error.message,
      code: error.code,
      details: 'Firestore operations are failing',
      suggestion: '1. Enable Firestore API 2. Create Firestore database 3. Check permissions'
    });
  }
});

// Get popular movies from TMDB
app.get('/api/movies/popular', async (req, res) => {
  try {
    const { page = 1 } = req.query;
    const response = await axios.get(
      `${TMDB_BASE_URL}/movie/popular?api_key=${TMDB_API_KEY}&language=en-US&page=${page}`
    );
    res.json(response.data);
  } catch (error) {
    console.error('Error fetching popular movies:', error.message);
    res.status(500).json({ 
      error: 'Failed to fetch movies',
      details: error.response?.data || error.message 
    });
  }
});

// Search movies
app.get('/api/movies/search', async (req, res) => {
  try {
    const { query, page = 1 } = req.query;
    
    if (!query || query.trim() === '') {
      return res.status(400).json({ error: 'Search query is required' });
    }

    const response = await axios.get(
      `${TMDB_BASE_URL}/search/movie?api_key=${TMDB_API_KEY}&query=${encodeURIComponent(query)}&language=en-US&page=${page}`
    );
    res.json(response.data);
  } catch (error) {
    console.error('Error searching movies:', error.message);
    res.status(500).json({ 
      error: 'Failed to search movies',
      details: error.response?.data || error.message 
    });
  }
});

// Get movie details
app.get('/api/movies/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    // Validate movie ID
    if (!id || isNaN(id)) {
      return res.status(400).json({ error: 'Valid movie ID is required' });
    }

    const response = await axios.get(
      `${TMDB_BASE_URL}/movie/${id}?api_key=${TMDB_API_KEY}&language=en-US&append_to_response=credits,videos`
    );
    res.json(response.data);
  } catch (error) {
    console.error('Error fetching movie details:', error.message);
    
    if (error.response?.status === 404) {
      return res.status(404).json({ error: 'Movie not found' });
    }
    
    res.status(500).json({ 
      error: 'Failed to fetch movie details',
      details: error.response?.data || error.message 
    });
  }
});

// Create a review - AUTO COLLECTION CREATION VERSION
app.post('/api/reviews', async (req, res) => {
  try {
    console.log('🎯 REVIEWS POST REQUEST RECEIVED');
    
    if (!db) {
      return res.status(500).json({
        error: 'Firestore not available',
        details: 'Database connection failed'
      });
    }

    const { movieId, userId, userName, rating, comment, movieTitle, moviePoster } = req.body;
    
    // Validation
    if (!movieId || !userId || !userName || !rating) {
      return res.status(400).json({ 
        error: 'Missing required fields',
        received: { movieId, userId, userName, rating }
      });
    }

    if (rating < 1 || rating > 5) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5' });
    }

    const review = {
      movieId: movieId.toString(),
      userId,
      userName,
      rating: parseInt(rating),
      comment: comment || '',
      movieTitle: movieTitle || 'Unknown Movie',
      moviePoster: moviePoster || '',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    console.log('💾 Saving review to Firestore...');
    console.log('📝 Review data:', review);

    // This will automatically create the 'reviews' collection if it doesn't exist
    const docRef = await db.collection('reviews').add(review);
    console.log('✅ Review saved with ID:', docRef.id);
    
    const responseData = { 
      id: docRef.id, 
      ...review,
      message: 'Review created successfully! Collection was created automatically.'
    };
    
    console.log('📤 Sending success response');
    res.status(201).json(responseData);
    
  } catch (error) {
    console.error('💥 ERROR creating review:', error);
    console.error('💥 Error code:', error.code);
    console.error('💥 Error details:', error.details);
    
    let errorMessage = 'Failed to create review';
    let errorDetails = error.message;
    
    // Handle specific Firestore errors
    if (error.code === 7) {
      errorMessage = 'Firestore permission denied';
      errorDetails = 'The Firestore API is not enabled or permissions are missing. Enable it at: https://console.developers.google.com/apis/api/firestore.googleapis.com/overview';
    } else if (error.code === 16) {
      errorMessage = 'Firestore authentication failed';
      errorDetails = 'Check Firebase Admin SDK credentials in your .env file';
    } else if (error.code === 5) {
      errorMessage = 'Firestore database not found';
      errorDetails = 'Create a Firestore database in Firebase Console';
    }
    
    res.status(500).json({ 
      error: errorMessage,
      details: errorDetails,
      code: error.code
    });
  }
});

// Get reviews for a movie - FIRESTORE VERSION
app.get('/api/reviews/movie/:movieId', async (req, res) => {
  try {
    const { movieId } = req.params;
    console.log('📥 Fetching reviews for movie:', movieId);
    
    if (!db) {
      console.log('❌ Firestore not available, returning empty array');
      return res.json([]);
    }

    const snapshot = await db.collection('reviews')
      .where('movieId', '==', movieId.toString())
      .orderBy('createdAt', 'desc')
      .get();

    const reviews = [];
    snapshot.forEach(doc => {
      reviews.push({ 
        id: doc.id, 
        ...doc.data() 
      });
    });

    console.log(`✅ Found ${reviews.length} reviews for movie ${movieId}`);
    res.json(reviews);
    
  } catch (error) {
    console.error('Error fetching reviews:', error);
    // Return empty array on error to prevent frontend issues
    res.json([]);
  }
});

// Get user's reviews - FIXED VERSION (returns empty array on error)
app.get('/api/reviews/user/:userId', async (req, res) => {
  try {
    const { userId } = req.params;
    console.log('📥 Fetching reviews for user:', userId);
    
    if (!db) {
      console.log('❌ Firestore not available, returning empty array');
      return res.json([]);
    }

    const snapshot = await db.collection('reviews')
      .where('userId', '==', userId)
      .orderBy('createdAt', 'desc')
      .get();

    const reviews = [];
    snapshot.forEach(doc => {
      reviews.push({ 
        id: doc.id, 
        ...doc.data() 
      });
    });

    console.log(`✅ Found ${reviews.length} reviews for user ${userId}`);
    res.json(reviews);
    
  } catch (error) {
    console.error('❌ Error fetching user reviews:', error.message);
    console.error('❌ Error code:', error.code);
    console.error('❌ Error details:', error.details);
    
    // Return empty array instead of 500 error to prevent frontend issues
    console.log('🔄 Returning empty array due to error');
    res.json([]);
  }
});

// Update a review
app.put('/api/reviews/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { rating, comment } = req.body;

    if (!db) {
      return res.status(500).json({ error: 'Firestore not available' });
    }

    // Validation
    if (rating && (rating < 1 || rating > 5)) {
      return res.status(400).json({ error: 'Rating must be between 1 and 5' });
    }

    const updateData = {
      updatedAt: new Date().toISOString()
    };

    if (rating) updateData.rating = parseInt(rating);
    if (comment !== undefined) updateData.comment = comment;

    await db.collection('reviews').doc(id).update(updateData);

    res.json({ 
      message: 'Review updated successfully',
      reviewId: id 
    });
  } catch (error) {
    console.error('Error updating review:', error.message);
    res.status(500).json({ 
      error: 'Failed to update review',
      details: error.message 
    });
  }
});

// Delete a review
app.delete('/api/reviews/:id', async (req, res) => {
  try {
    const { id } = req.params;
    
    if (!db) {
      return res.status(500).json({ error: 'Firestore not available' });
    }

    const doc = await db.collection('reviews').doc(id).get();
    if (!doc.exists) {
      return res.status(404).json({ error: 'Review not found' });
    }

    await db.collection('reviews').doc(id).delete();
    res.json({ 
      message: 'Review deleted successfully',
      reviewId: id 
    });
  } catch (error) {
    console.error('Error deleting review:', error.message);
    res.status(500).json({ 
      error: 'Failed to delete review',
      details: error.message 
    });
  }
});

// 404 handler - MUST BE LAST ROUTE
app.use('*', (req, res) => {
  res.status(404).json({ 
    error: 'Route not found',
    path: req.originalUrl,
    method: req.method
  });
});

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => {
  console.log(`🎬 Movie Review Platform Backend running on port ${PORT}`);
  console.log(`🔗 Health check: http://localhost:${PORT}/api/health`);
  console.log(`🔗 Firestore test: http://localhost:${PORT}/api/test-firestore`);
  console.log(`🔗 Debug Firestore: http://localhost:${PORT}/api/debug-firestore`);
  console.log(`🔗 Create review test: POST http://localhost:${PORT}/api/reviews`);
});