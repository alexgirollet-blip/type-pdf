# Makes docs/examples/diagram-lines.pdf: answer lines that sit right beside a circuit diagram (its wires and letters
# just to the left of the lines). They're one answer space, not one per line.
#   python3 docs/examples/make-diagram-lines.py docs/examples/diagram-lines.pdf      (needs reportlab)
import sys
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas

W, H = A4
c = canvas.Canvas(sys.argv[1] if len(sys.argv) > 1 else "diagram-lines.pdf")
c.setFont("Helvetica-Bold", 13); c.drawString(50, H - 80, "Discharging")
# the circuit, on the left
c.setLineWidth(1)
x0, x1, yt, yb = 60, 300, H - 140, H - 300
c.line(x0, yt, 175, yt); c.circle(178, yt, 3)                       # wire to A
c.line(205, yt, x1, yt); c.circle(202, yt, 3)                       # wire from B
c.line(x0, yt, x0, yb); c.line(x0, yb, x1, yb); c.line(x1, yt, x1, yb)
c.line(185, yt - 40, 202, yt); c.line(185, yt - 40, 185, yt - 70)  # switch
c.line(160, yt - 70, 210, yt - 70); c.line(160, yt - 80, 210, yt - 80); c.line(185, yt - 80, 185, yb)   # capacitor
c.rect(x1 - 6, yt - 110, 12, 40)                                    # resistor
c.setFont("Times-Roman", 16)
for s, x, y in [("A", 170, yt - 20), ("B", 205, yt - 20), ("1", 165, yt - 62), ("2", 165, yt - 98), ("C", 215, yt - 82), ("R", 278, yt - 95), ("V", 72, yt - 92)]:
    c.drawString(x, y, s)
c.line(48, yt - 85, 72, yt - 85)                                    # battery
# the question and its six lines, on the right, starting just past the diagram
c.setFont("Helvetica", 12); c.drawString(330, H - 120, "Describe what happens when the switch is moved to position B.")
c.setLineWidth(0.6)
for k in range(6):
    y = H - 150 - k * 34
    c.setDash(1, 2) if k >= 4 else c.setDash(3, 1.5)
    c.line(330, y, W - 40, y)
c.setDash()
c.setFont("Helvetica", 8); c.drawString(60, 30, "TypePDF test: lines beside a diagram")
c.save()
