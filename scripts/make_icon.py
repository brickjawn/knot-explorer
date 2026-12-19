# Regenerate with: python3 scripts/make_icon.py (writes public/icon.svg and public/icon-maskable.svg)
# Ink trefoil on paper: the app icon. Alternating crossings: the over-strand
# gets a paper halo that cuts the under-strand, then is redrawn on top.
import math
N=1440
P=lambda t:(math.sin(t)+2*math.sin(2*t), math.cos(t)-2*math.cos(2*t))
pts=[P(2*math.pi*i/N) for i in range(N)]
cr=[]
for i in range(N):
    for j in range(i+80,N):
        if N-(j-i)<80: continue
        d=math.dist(pts[i],pts[j])
        if d<0.01: cr.append((d,i,j))
cr.sort(); picked=[]
for d,i,j in cr:
    if all(min(abs(i-a),N-abs(i-a))>60 and min(abs(j-b),N-abs(j-b))>60 for _,a,b in picked): picked.append((d,i,j))
picked=picked[:3]
enc=sorted([(i,k) for k,(_,i,j) in enumerate(picked)]+[(j,k) for k,(_,i,j) in enumerate(picked)])
over=[idx for n,(idx,k) in enumerate(enc) if n%2==0]
for k in range(3): assert sum(1 for idx,kk in enc if kk==k and idx in over)==1
xs=[p[0] for p in pts]; ys=[p[1] for p in pts]
S=512; pad=100; w=34
sc=(S-2*pad)/max(max(xs)-min(xs),max(ys)-min(ys))
cx=(max(xs)+min(xs))/2; cy=(max(ys)+min(ys))/2
Q=[(S/2+(p[0]-cx)*sc, S/2-(p[1]-cy)*sc+8) for p in pts]
step=sum(math.dist(Q[i],Q[(i+1)%N]) for i in range(N))/N
def path(c,half_px):
    h=int(half_px/step)+1
    q=[Q[k%N] for k in range(c-h,c+h+1)]
    return "M"+" L".join(f"{x:.1f},{y:.1f}" for x,y in q)
full="M"+" L".join(f"{x:.1f},{y:.1f}" for x,y in Q[::2])+"Z"
ov="".join(f'<path d="{path(i,40)}" stroke="#F3EFE6" stroke-width="{w+28}" stroke-linecap="butt"/><path d="{path(i,64)}" stroke="#1E3550" stroke-width="{w}" stroke-linecap="butt"/>' for i in over)
def svg(rx):
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}"><rect width="{S}" height="{S}" rx="{rx}" fill="#F3EFE6"/><g fill="none" stroke-linejoin="round"><path d="{full}" stroke="#1E3550" stroke-width="{w}"/>{ov}</g></svg>'
open('public/icon.svg','w').write(svg(112))
open('public/icon-maskable.svg','w').write(svg(0))
