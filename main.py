import cv2
from ultralytics import YOLO

model = YOLO('best.pt') 


cap = cv2.VideoCapture(0)


if not cap.isOpened():
    print("ไม่สามารถเปิดกล้องได้")
    exit()

print("กดปุ่ม 'esc' เพื่อเลิกใช้งาน")

while True:
    
    ret, frame = cap.read()
    if not ret:
        break

   
    results = model.predict(source=frame, conf=0.5, stream=True)

    for r in results:
        annotated_frame = r.plot()

    cv2.imshow("Tomato Leaf Disease Detection", annotated_frame)

   
    if cv2.waitKey(1) & 0xFF == 27:
        break


cap.release()
cv2.destroyAllWindows()