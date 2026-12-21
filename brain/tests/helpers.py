from face_brain.types import FaceObservation, Percept


def face(x=0.5, y=0.5, smile=0.0, size=0.3):
    return FaceObservation(center_x=x, center_y=y, width=size, height=size,
                           blendshapes={"mouthSmileLeft": smile, "mouthSmileRight": smile})


def percept(t, *faces):
    return Percept(timestamp=t, faces=faces)
