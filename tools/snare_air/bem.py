"""剛体円筒＋両端の膜の、外へ出る音（軸対称 BEM、まわりの波 m ごと）。e^{+iwt}"""
import numpy as np
C=343.;RHO=1.2
def mesh(R,H,h):
    # 端は細かく: 各辺を cos 刻みと等分の中間
    def grade(L,n): t=np.linspace(0,1,n+1); return L*(0.5*t+0.5*(1-np.cos(np.pi*t))/2)
    nr=max(6,int(np.ceil(R/h*1.3)));nz=max(6,int(np.ceil(H/h*1.3)))
    # 天面は中心から縁へ（縁だけ細かく）
    t=np.linspace(0,1,nr+1);g=R*(0.5*t+0.5*np.sin(np.pi*t/2))
    pts=[(r,H/2) for r in g]+[(R,H/2-z) for z in grade(H,nz)[1:]]+[(r,-H/2) for r in g[::-1][1:]]
    p=np.array(pts);a,b=p[:-1],p[1:]
    d=b-a;L=np.hypot(*d.T);n=np.stack([-d[:,1],d[:,0]],1)/L[:,None]
    mid=(a+b)/2
    s=np.sign((n*mid).sum(1));n*=s[:,None]
    side=np.where(np.arange(len(L))<nr,0,np.where(np.arange(len(L))<nr+nz,1,2))
    return a,b,L,n,mid,side
def gl(n):
    x,w=np.polynomial.legendre.leggauss(n);return (x+1)/2,w/2
def kern(k,m,x,y,ny,nt,power):
    """x:(Nx,2) y:(Nx or broadcast,Nq,2) → ∫dθ G cos(mθ), ∫ dG/dny cos"""
    t,w=gl(nt);th=np.pi*t**power;wt=2*np.pi*power*t**(power-1)*w
    ct=np.cos(th);c=np.cos(m*th)*wt
    rx,zx=x[...,0,None],x[...,1,None];ry,zy=y[...,0,None],y[...,1,None]
    dz=zy-zx;R2=rx*rx+ry*ry-2*rx*ry*ct+dz*dz;D=np.sqrt(np.maximum(R2,1e-14))
    G=np.exp(-1j*k*D)/(4*np.pi*D)
    dn=((ry-rx*ct)*ny[...,0,None]+dz*ny[...,1,None])/D
    return (G*c).sum(-1),((-1j*k-1/D)*G*dn*c).sum(-1)
def assemble(k,m,M,chief=True):
    a,b,L,n,mid,side=M;N=len(L)
    x=mid
    if chief:
        r=np.array([.13,.37,.59,.71,.83]);R=a[:,0].max();H=a[:,1].max()*2
        x=np.vstack([mid,np.stack([r*R,np.array([.11,-.23,.31,-.07,.17])*H],1)])
    A=np.zeros((len(x),N),complex);B=A.copy()
    nt=int(max(40,2.2*k*2*a[:,0].max()/np.pi*2+m*2+24))
    s,w=gl(3)
    y=a[None,:,None,:]+(b-a)[None,:,None,:]*s[None,None,:,None]
    G,D=kern(k,m,x[:,None,None,:],y,n[None,:,None,:],nt,2)
    ww=w[None,None,:]*L[None,:,None]*y[...,0]
    A=(D*ww).sum(-1);B=(G*ww).sum(-1)
    # 近い板は細かく積分し直す
    dist=np.hypot(x[:,None,0]-mid[None,:,0],x[:,None,1]-mid[None,:,1])
    I,Jj=np.where(dist<2.2*L[None,:]);
    t,tw=gl(10);t3=t**3;tw=3*t*t*tw
    d=b[Jj]-a[Jj];s0=np.clip(((x[I]-a[Jj])*d).sum(1)/L[Jj]**2,0,1)
    S=np.concatenate([s0[:,None]*(1-t3),s0[:,None]+(1-s0[:,None])*t3],1);W=np.concatenate([s0[:,None]*tw,(1-s0[:,None])*tw],1)
    y=a[Jj][:,None,:]+d[:,None,:]*S[...,None]
    G,D=kern(k,m,x[I][:,None,:],y,n[Jj][:,None,:],64,5)
    ww=W*L[Jj][:,None]*y[...,0]
    A[I,Jj]=(D*ww).sum(-1);B[I,Jj]=(G*ww).sum(-1)
    return A,B
def solve(k,m,M,v):
    """v:(N,K) 外向きの速さ → 面の圧力"""
    A,B=assemble(k,m,M);N=len(M[2])
    q=-1j*k*C*RHO*v
    lhs=-A.copy();lhs[:N]+=0.5*np.eye(N)
    p,*_=np.linalg.lstsq(lhs,-(B@q),rcond=None)
    return p,q
def field(k,m,M,p,q,x):
    """外の点 x:(P,2)（r,z）の圧力（cos mθ の係数）"""
    a,b,L,n,mid,side=M;s,w=gl(4)
    y=a[None,:,None,:]+(b-a)[None,:,None,:]*s[None,None,:,None]
    nt=int(max(60,4*k*a[:,0].max()/np.pi*2+2*m+40))
    G,D=kern(k,m,x[:,None,None,:],y,n[None,:,None,:],nt,1)
    ww=w[None,None,:]*L[None,:,None]*y[...,0]
    return (D*ww).sum(-1)@p-(G*ww).sum(-1)@q
if __name__=='__main__':
    import time
    R,H=.178,.165
    for f in (200,1000,3000,5000):
        k=2*np.pi*f/C;M=mesh(R,H,C/f/7 if f>2000 else .02);a,b,L,n,mid,side=M
        # 検算: 中の点音源（軸から離す代わりに軸上の2点）の式の答えと比べる
        def src(x,n=None):
            o=0
            for z0,q0 in((.03,1),(-.05,.6j)):
                d=x-np.array([0,z0]);r=np.hypot(d[:,0],d[:,1]);g=np.exp(-1j*k*r)/r*q0
                o=o+(g if n is None else g*(-1j*k-1/r)*(d*n).sum(1)/r)
            return o
        v=src(mid,n)/(-1j*k*C*RHO)
        t=time.time();p,q=solve(k,0,M,v[:,None])
        X=np.array([[.5,.5],[.86,-.5],[.05,1.]])
        print(f,len(L),'面の誤差',np.abs(p[:,0]-src(mid)).max()/np.abs(src(mid)).max(),'外の誤差',np.abs(field(k,0,M,p,q,X)[:,0]/src(X)-1).round(4),round(time.time()-t,2),'s')
