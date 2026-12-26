import numpy as np, wave
R=44100;BPM=100;B=60/BPM;T=20.0;n=int(R*T);L=np.zeros(n);Rr=np.zeros(n);rng=np.random.default_rng(4)
f=lambda m:440*2**((m-69)/12)
def put(x,at,l=1,r=1):
    i=int(at*R);e=min(n,i+len(x));
    if i<n:L[i:e]+=x[:e-i]*l;Rr[i:e]+=x[:e-i]*r
def lp(x,k):
    y=np.zeros_like(x);X=np.fft.rfft(x);q=np.fft.rfftfreq(len(x),1/R);return np.fft.irfft(X/(1+(q/k)**4)**.5,len(x))
ch=[[57,60,64,71],[53,57,60,67],[48,55,64,67],[55,59,62,69]]
bars=int(T/(4*B))+1
for b in range(bars):
    c=ch[b%4];at=b*4*B;d=4*B+.6;t=np.arange(int(d*R))/R;env=np.minimum(1,t/.5)*np.minimum(1,(d-t)/.9)
    for m in c:
        for det,l,r in((-.06,1,.35),(.06,.35,1)):
            w=sum(np.sin(2*np.pi*f(m+det)*k*t+k)/k**1.6 for k in range(1,7));put(lp(w,1500)*env*.045,at,l,r)
    # bajo
    if b>=1:
        for q in range(8):
            t=np.arange(int(B*.48*R))/R;x=(np.sin(2*np.pi*f(c[0]-12)*t)+.3*np.sin(4*np.pi*f(c[0]-12)*t))*np.exp(-t*5)*np.minimum(1,t/.006);put(x*.2,at+q*B/2)
    # arpegio con eco
    for q in range(16):
        m=c[[0,2,3,1,2,3,1,2][q%8]]+12+(12 if q%8 in(3,6) else 0);t=np.arange(int(.5*R))/R
        x=(np.sin(2*np.pi*f(m)*t)+.35*np.sin(4*np.pi*f(m)*t))*np.exp(-t*9)*np.minimum(1,t/.004)*.07
        for e,g in((0,1),(B*.75,.4),(B*1.5,.18)):put(x*g,at+q*B/4+e,.5+.5*((q+int(e>0))%2),1-.5*((q+int(e>0))%2))
    if b>=2:
        for q in range(4):
            t=np.arange(int(.35*R))/R;k=np.sin(2*np.pi*(48*t+18*(1-np.exp(-t*28))/1.0*.35))*np.exp(-t*9);put(k*.55,at+q*B)
            t=np.arange(int(.05*R))/R;z=rng.standard_normal(len(t));z-=lp(z,6000);put(z*np.exp(-t*80)*.11,at+q*B+B/2,.7,1)
            if q%2:
                t=np.arange(int(.22*R))/R;z=rng.standard_normal(len(t));z=lp(z,5000)-lp(z,900);put(z*np.exp(-t*20)*.22,at+q*B)
s=np.stack([L,Rr],1);s=np.tanh(s*1.25);s*=.85/np.abs(s).max();fo=int(2.5*R);s[-fo:]*=np.linspace(1,0,fo)[:,None]**1.5
w=wave.open('musica.wav','wb');w.setnchannels(2);w.setsampwidth(2);w.setframerate(R);w.writeframes((s*32767).astype('<i2').tobytes())
