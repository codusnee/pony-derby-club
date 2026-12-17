# 승인된 캐릭터 스프라이트 정리: 밝은 테두리 제거, 가장자리 부드럽게, 그룹별 공통 크롭
import sys
from PIL import Image
import numpy as np, cv2
src_dir, out_dir = sys.argv[1], sys.argv[2]
names={'img02':'rear_blue_a','img03':'rear_red_a','img04':'rear_blue_b','img05':'rear_red_b',
 'img06':'side_blue_a','img07':'side_red_a','img08':'stand_blue','img09':'stand_red','img10':'side_blue_b','img11':'side_red_b'}
groups={'rear':['img02','img03','img04','img05'],'side':['img06','img07','img10','img11'],'stand':['img08','img09']}
def clean(f):
    x=np.array(Image.open(f'{src_dir}/{f}.png').convert('RGBA'))
    a=x[...,3].astype(np.float32)/255; rgb=x[...,:3].astype(np.float32)
    if f<'img06': return x
    m=(a>0.5).astype(np.uint8); er=cv2.erode(m,np.ones((3,3),np.uint8)); edge=(m==1)&(er==0)
    lum=rgb.mean(-1)
    inner=cv2.blur(lum*er,(5,5))/np.maximum(cv2.blur(er.astype(np.float32),(5,5)),1e-3)
    m2=m.copy(); m2[edge&(lum>inner+18)]=0
    a=cv2.GaussianBlur(m2.astype(np.float32),(3,3),0.6)
    a=np.minimum(a,cv2.dilate(m2,np.ones((3,3),np.uint8)).astype(np.float32))
    er2=cv2.erode(m2,np.ones((3,3),np.uint8)).astype(np.float32)
    w=cv2.blur(er2,(7,7)); col=np.dstack([cv2.blur(rgb[...,c]*er2,(7,7)) for c in range(3)])/np.maximum(w[...,None],1e-3)
    semi=(a>0)&(a<0.99)&(w>0.01); rgb[semi]=col[semi]
    return np.dstack([np.clip(rgb,0,255),np.clip(a*255,0,255)]).astype(np.uint8)
for g,fs in groups.items():
    ims={f:clean(f) for f in fs}
    bbs=[Image.fromarray(ims[f]).getbbox() for f in fs]
    bb=(min(b[0] for b in bbs)-2,min(b[1] for b in bbs)-2,max(b[2] for b in bbs)+2,max(b[3] for b in bbs)+2)
    for f in fs:
        Image.fromarray(ims[f]).crop(bb).save(f'{out_dir}/{names[f]}.png'); print(names[f],bb)
