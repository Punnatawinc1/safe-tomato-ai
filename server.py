
import asyncio
from pathlib import Path
import cv2
import numpy as np
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse
from fastapi.staticfiles import StaticFiles


BASE_DIR = Path(__file__).parent
STATIC_DIR = BASE_DIR / "static"
app = FastAPI(title="TomatoGuard AI", description="AI ตรวจจับโรคใบมะเขือเทศ")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

print("Loading YOLO model...")
from ultralytics import YOLO
model = YOLO(str(BASE_DIR / "best.pt"))
print(f" Model loaded! Classes: {list(model.names.values())}")

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")



@app.get("/", response_class=HTMLResponse)
async def root():
    response = FileResponse(str(STATIC_DIR / "index.html"))
    response.headers["Cache-Control"] = "no-cache, no-store, must-revalidate"
    response.headers["Pragma"] = "no-cache"
    response.headers["Expires"] = "0"
    return response

@app.websocket("/ws/detect")
async def websocket_detect(websocket: WebSocket):

    await websocket.accept()
    print("Client connected to WebSocket")
    try:
        while True:
            data = await websocket.receive_bytes()
            nparr = np.frombuffer(data, np.uint8)
            frame = cv2.imdecode(nparr, cv2.IMREAD_COLOR)
            if frame is None:
                await websocket.send_json({"error": "Invalid image", "detections": []})
                continue
            results = await asyncio.to_thread(
                model.predict, frame, conf=0.5, verbose=False
            )
            detections = []
            for r in results:
                if r.boxes is not None:
                    for box in r.boxes:
                        cls_id = int(box.cls[0])
                        cls_name = model.names[cls_id]
                        confidence = float(box.conf[0])
                        bbox = box.xyxy[0].tolist()
                        detections.append({
                            "class": cls_name,
                            "confidence": round(confidence, 2),
                            "bbox": [round(x, 1) for x in bbox]
                        })

            await websocket.send_json({
                "detections": detections,
                "image_width": frame.shape[1],
                "image_height": frame.shape[0]
            })

    except WebSocketDisconnect:
        print("Client disconnected from WebSocket")
    except Exception as e:
        print(f"WebSocket error: {e}")


@app.get("/api/classes")
async def get_model_classes():
    """Get the list of disease classes the model can detect."""
    return {"classes": model.names}


# ═══════════════════════════════════════════════════════════
# Run Server
# ═══════════════════════════════════════════════════════════

if __name__ == "__main__":
    import uvicorn
    import socket
    import os

    # Railway provides PORT env variable; fallback to 8000 for local dev
    PORT = int(os.environ.get("PORT", 8000))
    IS_RAILWAY = "RAILWAY_ENVIRONMENT" in os.environ or "RAILWAY_SERVICE_NAME" in os.environ

    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        local_ip = s.getsockname()[0]
        s.close()
    except Exception:
        local_ip = "127.0.0.1"

    public_url = None

    # Only use ngrok for local development, not on Railway
    if not IS_RAILWAY:
        try:
            from pyngrok import ngrok, conf

            public_tunnel = ngrok.connect(PORT, "http")
            public_url = public_tunnel.public_url

            # Ensure HTTPS
            if public_url.startswith("http://"):
                public_url = public_url.replace("http://", "https://", 1)

        except Exception as e:
            print(f"⚠️  ngrok ไม่สามารถเปิดได้: {e}")
            print("   (แอปยังใช้งานได้ผ่าน LAN ตามปกติ)\n")

    # ─── Print startup info ───────────────────────────────
    print("\n" + "=" * 60)
    print("  🍅 Safe Tomato AI — Tomato Disease Detection")
    print("=" * 60)
    if IS_RAILWAY:
        print(f"  🚀 Running on Railway (port {PORT})")
    else:
        print(f"  📡 Local:     http://localhost:{PORT}")
        print(f"  📡 LAN:       http://{local_ip}:{PORT}")
        if public_url:
            print(f"  🌐 Public:    {public_url}")
            print(f"     👉 {public_url}")
    print("=" * 60 + "\n")

    uvicorn.run(
        app,
        host="0.0.0.0",
        port=PORT,
        log_level="info"
    )
