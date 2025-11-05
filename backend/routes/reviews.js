// backend/routes/reviews.js
const express = require('express');
const router = express.Router();
const { db } = require('../firebase-admin');

// GET reviews for a specific movie
router.get('/movie/:movieId', async (req, res) => {
  try {
    const { movieId } = req.params;
    
    const reviewsRef = db.collection('reviews');
    const snapshot = await reviewsRef
      .where('movieId', '==', parseInt(movieId))
      .orderBy('createdAt', 'desc')
      .get();
    
    if (snapshot.empty) {
      return res.json({ reviews: [] });
    }
    
    const reviews = [];
    snapshot.forEach(doc => {
      reviews.push({
        id: doc.id,
        ...doc.data()
      });
    });
    
    res.json({ reviews });
  } catch (error) {
    console.error('Error fetching reviews:', error);
    res.status(500).json({ 
      error: 'Failed to fetch reviews',
      details: error.message 
    });
  }
});

// POST a new review
router.post('/', async (req, res) => {
  try {
    const { movieId, userId, rating, comment } = req.body;
    
    const reviewData = {
      movieId: parseInt(movieId),
      userId,
      rating: parseInt(rating),
      comment,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    
    const docRef = await db.collection('reviews').add(reviewData);
    
    res.json({ 
      success: true, 
      reviewId: docRef.id,
      ...reviewData
    });
  } catch (error) {
    console.error('Error creating review:', error);
    res.status(500).json({ 
      error: 'Failed to create review',
      details: error.message 
    });
  }
});

module.exports = router;