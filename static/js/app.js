/**
 * TomatoGuard AI — Main Application
 * Camera + WebSocket Detection + Bounding Box Overlay + Disease Info
 */

// ═══════════════════════════════════════════════════════════
// Disease Configuration
// ═══════════════════════════════════════════════════════════

const DISEASE_CONFIG = {
    'Early_Blight': {
        color: '#FF6B35',
        nameTh: 'โรคใบไหม้ระยะเริ่มต้น',
        icon: '🟠',
        desc: 'พบจุดสีน้ำตาลเข้มบนใบ มีวงสีเหลืองล้อมรอบ'
    },
    'Healthy': {
        color: '#2ECC71',
        nameTh: 'สุขภาพดี',
        icon: '🟢',
        desc: 'ใบมะเขือเทศมีสุขภาพดี ไม่พบโรค'
    },
    'Late_Blight': {
        color: '#E74C3C',
        nameTh: 'โรคใบไหม้ตอนปลาย',
        icon: '🔴',
        desc: 'พบแผลสีน้ำตาลดำขนาดใหญ่ ลุกลามเร็ว'
    },
    'Leaf_Miner': {
        color: '#F39C12',
        nameTh: 'หนอนชอนใบ',
        icon: '🟡',
        desc: 'พบรอยทางสีขาวคดเคี้ยวบนใบ'
    },
    'Leaf_Mold': {
        color: '#9B59B6',
        nameTh: 'โรคราใบ',
        icon: '🟣',
        desc: 'ด้านบนใบมีจุดสีเหลือง ด้านล่างมีราสีม่วง'
    },
    'Mosaic_Virus': {
        color: '#3498DB',
        nameTh: 'ไวรัสโมเสก',
        icon: '🔵',
        desc: 'ใบมีลายด่างสีเขียวอ่อนสลับเข้ม ใบบิดงอ'
    },
    'Septoria': {
        color: '#E67E22',
        nameTh: 'โรคใบจุดเซปทอเรีย',
        icon: '🟤',
        desc: 'พบจุดกลมเล็กสีน้ำตาลจำนวนมากบนใบ'
    },
    'Spider_Mites': {
        color: '#1ABC9C',
        nameTh: 'ไรแดง',
        icon: '🩵',
        desc: 'ใบมีจุดสีเหลืองเล็กกระจาย ใต้ใบมีใย'
    },
    'Yellow_Leaf_Curl_Virus': {
        color: '#F1C40F',
        nameTh: 'ไวรัสใบหงิกเหลือง',
        icon: '💛',
        desc: 'ใบม้วนงอขึ้น เหลือง ต้นแคระแกร็น'
    }
};

// Normalize class names (handle spaces/underscores/case)
const normalizeClassName = (name) => {
    if (DISEASE_CONFIG[name]) return name;
    const underscored = name.replace(/\s+/g, '_');
    if (DISEASE_CONFIG[underscored]) return underscored;
    for (const key in DISEASE_CONFIG) {
        if (key.replace(/_/g, ' ').toLowerCase() === name.replace(/_/g, ' ').toLowerCase()) return key;
    }
    return name;
};

const getConfig = (className) => {
    const normalized = normalizeClassName(className);
    return DISEASE_CONFIG[normalized] || {
        color: '#888888',
        nameTh: className,
        icon: '⬜',
        desc: ''
    };
};


// ═══════════════════════════════════════════════════════════
// TomatoGuard App Class
// ═══════════════════════════════════════════════════════════

class TomatoGuardApp {
    constructor() {
        // DOM elements
        this.video = document.getElementById('camera-feed');
        this.canvas = document.getElementById('detection-canvas');
        this.ctx = this.canvas.getContext('2d');

        this.btnStart = document.getElementById('btn-start-detection');
        this.btnStop = document.getElementById('btn-stop-detection');

        this.loadingScreen = document.getElementById('loading-screen');
        this.appEl = document.getElementById('app');
        this.statusEl = document.getElementById('status');
        this.fpsEl = document.getElementById('fps-counter');
        this.detectionListEl = document.getElementById('detection-list');
        this.detectionCountEl = document.getElementById('detection-count');
        this.cameraErrorEl = document.getElementById('camera-error');
        this.cameraErrorMsg = document.getElementById('camera-error-msg');

        // State
        this.ws = null;
        this.isDetecting = false;
        this.waitingForResult = false;
        this.currentDetections = [];
        this.imageWidth = 640;
        this.imageHeight = 480;
        this.facingMode = 'environment';
        this.stream = null;

        // FPS tracking
        this.frameCount = 0;
        this.lastFpsTime = Date.now();
        this.fps = 0;

        // Temp canvas for sending frames
        this.sendCanvas = document.createElement('canvas');
        this.sendCtx = this.sendCanvas.getContext('2d');

        this.init();
    }

    async init() {
        try {
            await this.startCamera();
            this.connectWebSocket();
            this.setupControls();
            this.startRenderLoop();

            // Hide loading, show app
            setTimeout(() => {
                this.loadingScreen.classList.add('fade-out');
                this.appEl.classList.remove('hidden');
                setTimeout(() => {
                    this.loadingScreen.style.display = 'none';
                }, 500);
            }, 800);
        } catch (err) {
            console.error('Init error:', err);
            this.showCameraError(err.message);
            this.loadingScreen.classList.add('fade-out');
            this.appEl.classList.remove('hidden');
        }
    }


    // ─── Camera ──────────────────────────────────────────

    async startCamera() {
        try {
            if (this.stream) {
                this.stream.getTracks().forEach(track => track.stop());
            }

            const constraints = {
                video: {
                    facingMode: this.facingMode,
                    width: { ideal: 640 },
                    height: { ideal: 480 }
                },
                audio: false
            };

            this.stream = await navigator.mediaDevices.getUserMedia(constraints);
            this.video.srcObject = this.stream;

            await new Promise((resolve) => {
                this.video.onloadedmetadata = () => {
                    this.video.play();
                    resolve();
                };
            });

            // Set canvas sizes to match video
            this.canvas.width = this.video.videoWidth;
            this.canvas.height = this.video.videoHeight;
            this.sendCanvas.width = this.video.videoWidth;
            this.sendCanvas.height = this.video.videoHeight;

            this.cameraErrorEl.classList.add('hidden');
            console.log(`📷 Camera started: ${this.video.videoWidth}x${this.video.videoHeight}`);
        } catch (err) {
            console.error('Camera error:', err);
            this.showCameraError(err.message);
            throw err;
        }
    }

    showCameraError(message) {
        this.cameraErrorEl.classList.remove('hidden');
        this.btnStart?.classList.add('hidden'); // ซ่อนปุ่มเริ่มการตรวจจับเมื่อเกิดข้อผิดพลาด

        const msg = (message || '').toLowerCase();
        if (msg.includes('notallowed') || msg.includes('permission') || msg.includes('denied')) {
            this.cameraErrorMsg.textContent = 'กรุณาอนุญาตสิทธิการเข้าถึงกล้องในการตั้งค่าเบราว์เซอร์ของคุณ เพื่อใช้งาน';
        } else if (msg.includes('notfound') || msg.includes('devicesnotfound')) {
            this.cameraErrorMsg.textContent = 'ไม่พบกล้องบนอุปกรณ์นี้ กรุณาตรวจสอบการเชื่อมต่อของกล้อง';
        } else if (msg.includes('notreadable') || msg.includes('in use')) {
            this.cameraErrorMsg.textContent = 'กล้องกำลังถูกใช้งานโดยแอปพลิเคชันอื่นอยู่';
        } else {
            this.cameraErrorMsg.textContent = 'ไม่สามารถเข้าถึงกล้องได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง';
        }
    }


    async switchCamera() {
        this.facingMode = this.facingMode === 'environment' ? 'user' : 'environment';
        try {
            await this.startCamera();
            this.showToast('สลับกล้องสำเร็จ', 'success');
        } catch (err) {
            this.facingMode = this.facingMode === 'environment' ? 'user' : 'environment';
            this.showToast('ไม่สามารถสลับกล้องได้', 'error');
        }
    }


    // ─── WebSocket ───────────────────────────────────────

    connectWebSocket() {
        const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
        const wsUrl = `${protocol}//${window.location.host}/ws/detect`;

        this.ws = new WebSocket(wsUrl);

        this.ws.onopen = () => {
            console.log('📡 WebSocket connected');
            this.setStatus('connected', 'พร้อมใช้งาน');
        };

        this.ws.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                if (!data.error) {
                    this.currentDetections = data.detections || [];
                    this.imageWidth = data.image_width || this.canvas.width;
                    this.imageHeight = data.image_height || this.canvas.height;
                    this.updateDiseasePanel();
                }
            } catch (e) {
                console.error('Parse error:', e);
            }
            this.waitingForResult = false;
        };

        this.ws.onclose = () => {
            this.setStatus('disconnected', 'ไม่พร้อมใช้งาน โปรดตรวจสอบอินเตอร์หรือรีเฟรซหน้าเว็บ');
            setTimeout(() => {
                if (this.isDetecting) {
                    this.setStatus('connecting', 'กำลังเชื่อมต่อ...');
                    this.connectWebSocket();
                }
            }, 2000);
        };

        this.ws.onerror = (err) => {
            console.error('WebSocket error:', err);
        };
    }

    setStatus(className, text) {
        this.statusEl.className = `status ${className}`;
        this.statusEl.textContent = text;
    }


    // ─── Frame Sending & Rendering ───────────────────────

    startRenderLoop() {
        let lastSendTime = 0;
        const MIN_SEND_INTERVAL = 100;

        const loop = () => {
            const now = Date.now();
            if (
                this.isDetecting &&
                this.ws?.readyState === WebSocket.OPEN &&
                !this.waitingForResult &&
                (now - lastSendTime) >= MIN_SEND_INTERVAL
            ) {
                this.sendFrame();
                lastSendTime = now;
            }

            this.drawDetections();

            // FPS counter
            this.frameCount++;
            if (now - this.lastFpsTime >= 1000) {
                this.fps = this.frameCount;
                this.frameCount = 0;
                this.lastFpsTime = now;
                this.fpsEl.textContent = `${this.fps} FPS`;
            }

            requestAnimationFrame(loop);
        };

        requestAnimationFrame(loop);
    }

    sendFrame() {
        if (!this.video.videoWidth) return;

        this.sendCtx.drawImage(this.video, 0, 0);

        this.sendCanvas.toBlob((blob) => {
            if (blob && this.ws?.readyState === WebSocket.OPEN) {
                this.ws.send(blob);
                this.waitingForResult = true;
            }
        }, 'image/jpeg', 0.6);
    }

    drawDetections() {
        this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
        if (!this.currentDetections.length) return;

        const scaleX = this.canvas.width / this.imageWidth;
        const scaleY = this.canvas.height / this.imageHeight;

        for (const det of this.currentDetections) {
            const config = getConfig(det.class);
            const [x1, y1, x2, y2] = det.bbox;

            const x = x1 * scaleX;
            const y = y1 * scaleY;
            const w = (x2 - x1) * scaleX;
            const h = (y2 - y1) * scaleY;
            const color = config.color;

            // Glow
            this.ctx.shadowColor = color;
            this.ctx.shadowBlur = 12;

            // Bounding box
            this.ctx.strokeStyle = color;
            this.ctx.lineWidth = 2.5;
            this.ctx.strokeRect(x, y, w, h);

            // Corner accents
            this.ctx.shadowBlur = 0;
            const cornerLen = Math.min(20, w * 0.2, h * 0.2);
            this.ctx.lineWidth = 4;
            this.ctx.beginPath();
            this.ctx.moveTo(x, y + cornerLen); this.ctx.lineTo(x, y); this.ctx.lineTo(x + cornerLen, y);
            this.ctx.moveTo(x + w - cornerLen, y); this.ctx.lineTo(x + w, y); this.ctx.lineTo(x + w, y + cornerLen);
            this.ctx.moveTo(x + w, y + h - cornerLen); this.ctx.lineTo(x + w, y + h); this.ctx.lineTo(x + w - cornerLen, y + h);
            this.ctx.moveTo(x + cornerLen, y + h); this.ctx.lineTo(x, y + h); this.ctx.lineTo(x, y + h - cornerLen);
            this.ctx.stroke();

            // Label
            const confidence = Math.round(det.confidence * 100);
            const label = `${det.class.replace(/_/g, ' ')} ${confidence}%`;
            this.ctx.font = 'bold 13px "Kanit", sans-serif';
            const textW = this.ctx.measureText(label).width + 14;
            const textH = 22;
            const labelY = y > textH + 4 ? y - textH - 4 : y + 4;

            this.ctx.fillStyle = color;
            this.ctx.beginPath();
            this.ctx.roundRect(x, labelY, textW, textH, 4);
            this.ctx.fill();

            this.ctx.fillStyle = '#FFFFFF';
            this.ctx.fillText(label, x + 7, labelY + 15);
        }

        this.ctx.shadowBlur = 0;
    }


    // ─── Disease Info Panel ──────────────────────────────

    updateDiseasePanel() {
        const count = this.currentDetections.length;
        this.detectionCountEl.textContent = `${count} รายการ`;

        if (count === 0) {
            this.detectionListEl.innerHTML =
                '<div class="no-detection">ส่องใบมะเขือเทศเพื่อเริ่มตรวจจับ</div>';
            return;
        }

        // Group by class, keep highest confidence
        const grouped = {};
        for (const det of this.currentDetections) {
            const key = normalizeClassName(det.class);
            if (!grouped[key] || det.confidence > grouped[key].confidence) {
                grouped[key] = det;
            }
        }

        let html = '';
        for (const [key, det] of Object.entries(grouped)) {
            const config = getConfig(det.class);
            const confidence = Math.round(det.confidence * 100);
            const displayName = det.class.replace(/_/g, ' ');
            const isHealthy = key === 'Healthy';

            html += `
                <div class="detection-item ${isHealthy ? 'healthy' : 'disease'}">
                    <div class="detection-dot" style="color:${config.color}; background:${config.color}"></div>
                    <div class="detection-info">
                        <div class="detection-name">${displayName}</div>
                        <div class="detection-name-th">${config.nameTh}</div>
                        ${config.desc ? `<div class="detection-desc">${config.desc}</div>` : ''}
                    </div>
                    <div class="detection-confidence" style="color:${config.color}">
                        ${confidence}%
                    </div>
                </div>
            `;
        }

        this.detectionListEl.innerHTML = html;
    }


    // ─── Controls ────────────────────────────────────────

    setupControls() {
        // How To Use Overlay Toggle
        const howToUseOverlay = document.getElementById('how-to-use-overlay');
        document.getElementById('btn-how-to-use').addEventListener('click', () => {
            howToUseOverlay.classList.remove('hidden');
        });
        document.getElementById('btn-close-how-to-use').addEventListener('click', () => {
            howToUseOverlay.classList.add('hidden');
        });
        howToUseOverlay.addEventListener('click', (e) => {
            if (e.target === howToUseOverlay) {
                howToUseOverlay.classList.add('hidden');
            }
        });

        // Toggle Diseases Catalog Overlay
        const overlay = document.getElementById('diseases-overlay');
        document.getElementById('btn-close-diseases').addEventListener('click', () => {
            overlay.classList.add('hidden');
        });
        overlay.addEventListener('click', (e) => {
            if (e.target === overlay) {
                overlay.classList.add('hidden');
            }
        });

        // Menu Actions (now inside How To Use)
        document.getElementById('menu-btn-info').addEventListener('click', () => {
            howToUseOverlay.classList.add('hidden');
            overlay.classList.remove('hidden');
        });

        document.getElementById('menu-btn-switch').addEventListener('click', () => {
            this.switchCamera();
            howToUseOverlay.classList.add('hidden');
        });

        // Start Detection
        this.btnStart?.addEventListener('click', () => {
            this.isDetecting = true;
            this.video.classList.remove('video-blurred');
            this.canvas.classList.remove('video-blurred');
            this.btnStart.classList.add('hidden');
            this.btnStop.classList.remove('hidden');
            this.showToast('เริ่มการทำงานแล้ว!', 'success');
        });

        // Stop Detection
        this.btnStop?.addEventListener('click', () => {
            this.isDetecting = false;
            this.video.classList.add('video-blurred');
            this.canvas.classList.add('video-blurred');
            this.btnStart.classList.remove('hidden');
            this.btnStop.classList.add('hidden');
            this.currentDetections = [];
            this.updateDiseasePanel();
            this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
            this.showToast('หยุดการทำงานแล้ว!', 'success');
        });
    }


    // ─── Toast Notifications ─────────────────────────────

    showToast(message, type = 'success') {
        const container = document.getElementById('toast-container');
        const toast = document.createElement('div');
        toast.className = `toast ${type}`;
        toast.textContent = message;
        container.appendChild(toast);
        setTimeout(() => toast.remove(), 2500);
    }
}


// ═══════════════════════════════════════════════════════════
// Initialize
// ═══════════════════════════════════════════════════════════

document.addEventListener('DOMContentLoaded', () => {
    window.app = new TomatoGuardApp();
});
