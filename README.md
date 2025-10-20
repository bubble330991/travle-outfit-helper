# Travel Outfit Helper (Quickstart)

## Run with Docker

```bash
docker build -t travel-outfit-helper:latest .
docker run --rm -d -p 8080:80 --name travel-outfit-helper travel-outfit-helper:latest
```

Open: `http://localhost:8080`

## Or run without Docker (simple local server)

```bash
python3 -m http.server 8000
```

Open: `http://localhost:8000`

## Login

- Username: `student`
- Password: `gis123` 