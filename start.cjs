import('./dist/main.js').catch((err) => {
  console.error('Failed to start SilkKite backend:', err);
  process.exit(1);
});
