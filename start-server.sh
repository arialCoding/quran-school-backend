# Build the image and tag it (-t) with a name
docker build -t quran-school-backend .

docker rm -f backend-api >/dev/null 2>&1 || true

# Run the container in the background (-d) and map host port to container port (-p)
docker run -d -p 3000:3000 \
  --env-file .env \
  -v quran-school-data:/app/data \
  --name backend-api \
  quran-school-backend
