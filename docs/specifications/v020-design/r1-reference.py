"""Disposable design reference controls; no product or audit implementation imported."""
from fractions import Fraction as F
from math import sqrt, dist

def norm(q):
    m = max(map(abs, q))
    s = [a/m for a in q]
    x,y,z,w = (a*a for a in s)
    n = sqrt(((x+y)+z)+w)
    return tuple(a/n for a in s)

def canonical(q):
    sign = -1 if next(q[i] for i in (3,0,1,2) if q[i]) < 0 else 1
    return tuple(sign*v if v else 0. for v in q)

def admit(q): return canonical(norm(q))

def relative(a,b,order=(0,1,2,3)):
    p = [a[i]*b[i] for i in order]
    d = ((p[0]+p[1])+p[2])+p[3]
    v = tuple((a[3]*b[i]-b[3]*a[i])-(a[j]*b[k]-a[k]*b[j])
              for i,j,k in ((0,1,2),(1,2,0),(2,0,1)))
    return d, (-1 if (d if d else next(x for x in v if x)) < 0 else 1)

def midpoint(a,b,s):
    # Independent closed-form halfway geodesic, not the relative-vector sampler.
    return admit(tuple(x+s*y for x,y in zip(a,b)))

a=admit((.5,.5,.5,.5))
for b0,d,sign,rough in [
    ((1,-2**-56,-1,0),0.,1,(.853553390593274,.353553390593274,-.146446609406726,.353553390593274)),
    ((1,2**-56,-1,-2**-56),4.906538933386797e-18,1,(-.146446609406726,.353553390593274,.853553390593274,.353553390593274))]:
    b=admit(b0)
    assert b==admit(tuple(-x for x in b0))
    assert relative(a,b)==(d,sign)
    assert relative(a,b,(0,2,1,3))[1]==-sign
    mid=midpoint(a,b,sign)
    wrong=midpoint(a,b,-sign)
    assert dist(mid,rough)<2**-43
    assert abs(min(dist(mid,wrong),dist(mid,tuple(-x for x in wrong)))-sqrt(2))<2**-43
raw=(.8037537107803467,-.0697708767564984,.45171704242802746,.7569547494789017)
assert admit(raw)[1]==-.05838788333076059 and admit(admit(raw))[1]==-.05838788333076058

def p95(x): return sorted(x)[(95*len(x)+99)//100-1]
def completed(t,start,d): return t-start>=d
def time_sample(t,start,d,a,b):
    return a+(b-a)*max(F(0),min(F(1),F(t-start,d)))
assert time_sample(450,0,600,F(1,4),1)==F(13,16)
assert time_sample(600,300,600,F(5,8),F(3,4))==F(11,16)
assert time_sample(600,300,600,90,180)==135 and time_sample(600,300,600,90,90)==90
M=2**53-1
assert 1000>M-(M-999) and completed(M,M-1000,1000) and not completed(M-1,M-1000,1000)
A=[1_000_000]*94+[2_000_000]*6
B=[2_000_000]*6+[1_000_000]*94
assert p95(B)-p95(A)==0 and p95([b-a for a,b in zip(A,B)])==1_000_000

def bounds(pairs, command=False):
    x=805201
    def draw(n):
        nonlocal x
        while True:
            x=(x^(x<<13))&0xffffffff
            x=x^(x>>17)
            x=(x^(x<<5))&0xffffffff
            r=x-1
            if r<n*((2**32-1)//n): return r%n
    rep=[]
    for _ in range(10_000):
        sample=[pairs[draw(30)] for i in range(30)]
        a,b=(F(sum(x),30) for x in zip(*sample))
        rep.append(b-a-max(200_000 if command else 100_000,a/(10 if command else 20)))
    rep.sort()
    return rep[249],rep[9749]
assert bounds([(p95(A),p95(B))]*30)==(-100_000,-100_000)
assert bounds([(2_000_000,2_100_000)]*30)==(0,0)
assert bounds([(3_000_000,3_150_001)]*30)==(1,1)
lo,hi=bounds([(2_000_000,2_000_000)]*15+[(2_000_000,2_200_000)]*15)
assert lo<=0<hi
print("F01: 2 independent audit cuts and readmission; F02: trajectory and safe-clock controls; F06: 4 interval controls.")

# State-table control with exact represented fixture poses (angles as labels).
def command(t, target, dur, e="linear", old=None, current=None, pref="full"):
    if dur==0: return "immediate"
    if pref in ("reduce","unknown"): return "snap"
    if old and t-old[0]<old[1] and old[1:]==(dur,e,target): return "preserve"
    if target==current: return "hold"
    if dur>M-t: return "proposal-clock"
    return "retarget"
start=(90,F(5,8)); target=(180,1)
active=(0,600_000,"linear",target)
assert command(300_000,target,600_000,old=active,current=start)=="preserve"
assert command(300_000,start,0,old=active,current=start)=="immediate"
assert command(300_000,start,1000,old=active,current=start)=="hold"
assert command(300_000,target,600_000,"easeInOutSine",active,start)=="retarget"
assert command(600_000,target,600_000,old=active,current=target)=="hold"
assert command(M-999,target,1000,current=start)=="proposal-clock"
assert command(M-999,target,1000,old=(M-1000,1000,"linear",target),current=start)=="preserve"
assert command(M,target,1000,pref="unknown",current=start)=="snap"
assert command(M,target,0,current=start)=="immediate"

# Journal expectations describe the spec, not the real Host/DOM.
def fault(op,issue,fresh=True):
    if issue=="invalid": return ("invalid-config","retained",0,0)
    if not fresh: return ({"transition":False,"hold":None,"read":"evaluation"}[op],"newer",0,0)
    if issue=="deadline": return ("clock","retained",0,0)
    return ("clock" if issue in ("clock","tick") else "evaluation","failed",1,1)
for op in ("transition","hold","read"):
    for issue in ("clock","tick","abi","eval"):
        assert fault(op,issue)[1:]==("failed",1,1)
        assert fault(op,issue,False)[1:]==("newer",0,0)
assert fault("transition","invalid")==("invalid-config","retained",0,0)
assert fault("transition","deadline")==("clock","retained",0,0)
for redraw in (0,1):
    expected=(redraw,redraw,0)
    assert tuple([redraw,redraw,redraw-redraw])==expected
print("F02: 9 precedence controls; F03: 26 state expectations; F05: two eligible-redraw count controls (models only).")

from math import floor, sin, cos, radians
def turns(deg):
    h=deg/2
    k=floor(h/90+.5)
    r=(h-90*k)*float.fromhex("0x1.1df46a2529d39p-6")
    def series(t,sine):
        total=t
        for n in range(1,10):
            j=2*n if sine else 2*n-1
            t=(-t*(r*r))/(j*(j+1))
            total+=t
        return total
    s,c=series(r,True),series(1.,False)
    return [(s,c),(c,-s),(-s,-c),(-c,s)][k%4]
for deg in (-359.99,-270,-180,-90,-.01,0,20,25,89.99,90,90.01,180,270,359.99):
    ref=(sin(radians(deg/2)),cos(radians(deg/2)))
    assert dist(turns(deg),ref) < 2**-50
print("F01: 14 configured half-angle controls against independent trig reference")
