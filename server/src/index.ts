import app from './app';
// Use the configured port or default to 3005.
const PORT = process.env.PORT || 3005;

// Start listening for incoming requests.
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`)
})