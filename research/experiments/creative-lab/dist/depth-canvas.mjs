import { spatialFrame } from "./geometry.mjs";
import { cameraView, objectSample, worldLight } from "./camera.mjs";

const LIMIT = 270;
const bounds = { block: 1.47, orbit: 1.76, helix: 1.69, crystal: 1.82, wave: 1.73, particle: 1.89 };
const clamp = value => Math.min(1,Math.max(0,value));
const edge = (a,b,x,y) => (b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]);

function applyView(matrix,[x,y,z]) {
  return [
    matrix[0]*x+matrix[3]*y+matrix[6]*z,
    matrix[1]*x+matrix[4]*y+matrix[7]*z,
    matrix[2]*x+matrix[5]*y+matrix[8]*z,
  ];
}

function shade(rgb,diffuse,lighting,enabled) {
  if (!enabled) return rgb;
  const light = clamp(diffuse);
  const intensity = 0.16+0.7*lighting.ambient+0.61*lighting.directional*light;
  const highlight = 25.5*lighting.directional*light**9;
  return rgb.map(channel => Math.min(255,channel*intensity+highlight));
}

export function createDepthCanvas() {
  const depths = new Float32Array(LIMIT * LIMIT);
  return {
    canvasFor(parent) {
      const canvas = document.createElement("canvas");
      canvas.className = "spatial-canvas";
      canvas.setAttribute("aria-hidden","true");
      parent.append(canvas);
      return { canvas, context: canvas.getContext("2d"), image: null };
    },
    paint(target,widthCss,heightCss,config,timeline,cache,cameraOverride) {
      if (!target.context || widthCss<1 || heightCss<1) return;
      const ratio = Math.min(devicePixelRatio || 1, 1.35, LIMIT/Math.max(widthCss,heightCss));
      const w = Math.max(1,Math.round(widthCss*ratio));
      const h = Math.max(1,Math.round(heightCss*ratio));
      if (!target.image || target.image.width!==w || target.image.height!==h) {
        target.canvas.width=w;
        target.canvas.height=h;
        target.image=target.context.createImageData(w,h);
      }
      const small = Math.min(widthCss,heightCss)<=36;
      let scene = cache.get(small);
      if (!scene) {
        scene = spatialFrame(config.preset,objectSample(config.preset,config.object,timeline.object),config.object,config.material,small);
        cache.set(small,scene);
      }
      const image = target.image;
      const pixels = image.data;
      pixels.fill(0);
      depths.fill(0,0,w*h);
      const view = cameraOverride?.view ?? cameraView(config.camera,config.cameraMotion,timeline.camera);
      const [lx,ly,lz] = worldLight(config.lighting,view);
      const distance = config.camera.fit==="auto" ? bounds[config.preset]*3.9 : 6.1;
      const f = 1.615*(cameraOverride?.zoom ?? config.camera.zoom)*Math.min(w,h);
      const centerX = w/2;
      const centerY = h/2;
      const tx = config.camera.target;
      const lit = config.material.shading;
      const lighting = config.lighting;

      function point(world) {
        const camera = applyView(view,world.map((value,axis)=>value-tx[axis]));
        camera[2]=distance-camera[2];
        return camera;
      }
      function project([x,y,z]) {return [centerX+x*f/z,centerY-y*f/z,1/z];}

      function put(index,depth,rgb,alpha,writeDepth) {
        if (depth<depths[index]-0.000003 || alpha<=0) return;
        if (writeDepth) depths[index]=depth;
        const offset=index*4;
        if (alpha>=0.999 || !pixels[offset+3]) {
          pixels[offset]=rgb[0];
          pixels[offset+1]=rgb[1];
          pixels[offset+2]=rgb[2];
          pixels[offset+3]=alpha*255;
          return;
        }
        const old=pixels[offset+3]*(1-alpha)/255;
        const sum=alpha+old;
        pixels[offset]=(rgb[0]*alpha+pixels[offset]*old)/sum;
        pixels[offset+1]=(rgb[1]*alpha+pixels[offset+1]*old)/sum;
        pixels[offset+2]=(rgb[2]*alpha+pixels[offset+2]*old)/sum;
        pixels[offset+3]=sum*255;
      }

      function triangle(a,b,c,rgb,alpha,opaque) {
        const area=edge(a,b,c[0],c[1]);
        // Screen coordinates are Y-down. Front-facing CCW triangles have negative signed area here.
        if (Math.abs(area)<1e-7 || (opaque && area>0)) return;
        const minimumX=Math.max(0,Math.floor(Math.min(a[0],b[0],c[0])));
        const maximumX=Math.min(w-1,Math.ceil(Math.max(a[0],b[0],c[0])));
        const minimumY=Math.max(0,Math.floor(Math.min(a[1],b[1],c[1])));
        const maximumY=Math.min(h-1,Math.ceil(Math.max(a[1],b[1],c[1])));
        const inverse=1/area;
        for (let y=minimumY;y<=maximumY;y+=1) {
          for (let x=minimumX;x<=maximumX;x+=1) {
            const u=edge(b,c,x+0.5,y+0.5)*inverse;
            if (u<0) continue;
            const v=edge(c,a,x+0.5,y+0.5)*inverse;
            const q=1-u-v;
            if (v<0 || q<0) continue;
            put(y*w+x,u*a[2]+v*b[2]+q*c[2],rgb,alpha,opaque);
          }
        }
      }
      function drawFace(face) {
        const camera=face.points.map(point);
        if (camera.some(value=>value[2]<=0.18)) return;
        const screen=camera.map(project);
        const [nx,ny,nz]=applyView(view,face.normal);
        const color=shade(face.pigment,nx*lx+ny*ly+nz*lz,lighting,lit);
        for (let index=1;index<screen.length-1;index+=1)
          triangle(screen[0],screen[index],screen[index+1],color,face.alpha,face.alpha===1);
      }
      function drawSphere(sphere,position,mist) {
        const [cx,cy,z]=position;
        const r=sphere.radius;
        if(z<=r+0.18)return;
        const [sx,sy]=project(position);
        const extent=f*r*(1+Math.max(Math.abs(cx),Math.abs(cy))/z)/(z-r)+1;
        const left=Math.max(0,Math.floor(sx-extent));
        const right=Math.min(w-1,Math.ceil(sx+extent));
        const top=Math.max(0,Math.floor(sy-extent));
        const bottom=Math.min(h-1,Math.ceil(sy+extent));
        const k=cx*cx+cy*cy+z*z-r*r;
        const depthTint=clamp(0.5+(distance-z)*0.28);
        for (let y=top;y<=bottom;y+=1) {
          const rayY=(centerY-y-0.5)/f;
          for (let x=left;x<=right;x+=1) {
            const rayX=(x+0.5-centerX)/f;
            const a=rayX*rayX+rayY*rayY+1;
            const b=rayX*cx+rayY*cy+z;
            const discriminant=b*b-a*k;
            if (discriminant<=0) continue;
            const root=Math.sqrt(discriminant);
            const t=(b-root)/a;
            const depth=1/t;
            if (t<=0 || depth<depths[y*w+x]-0.000003) continue;
            const illumination=((t*rayX-cx)*lx+(t*rayY-cy)*ly+(z-t)*lz)/r;
            const color=shade(sphere.pigment,illumination,lighting,lit);
            const alpha=clamp(root/(r*0.32))*sphere.opacity*(mist?0.48+0.52*depthTint:1);
            put(y*w+x,depth,color,alpha,!mist);
          }
        }
      }
      function drawGuide(guide) {
        const points=guide.points.map(point);
        for(let i=1;i<points.length;i+=1){
          if (points[i-1][2]<0.18 || points[i][2]<0.18) continue;
          const [ax,ay,az]=project(points[i-1]);
          const [bx,by,bz]=project(points[i]);
          const count=Math.ceil(Math.max(Math.abs(ax-bx),Math.abs(ay-by)))||1;
          for (let n=0;n<count;n+=1) {
            const t=n/count;
            const x=Math.floor(ax+(bx-ax)*t);
            const y=Math.floor(ay+(by-ay)*t);
            if (x>=0&&x<w&&y>=0&&y<h) put(y*w+x,az+(bz-az)*t,guide.pigment,guide.alpha,false);
          }
        }
      }
      const faces=scene.faces??[];
      for (const face of faces) if (face.alpha===1) drawFace(face);
      const dots=(scene.dots??[]).map(sphere=>({sphere,position:point(sphere.point)})).sort((a,b)=>b.position[2]-a.position[2]);
      if (config.preset!=="particle") for (const {sphere,position} of dots) drawSphere(sphere,position,false);
      const transparent=faces.filter(face=>face.alpha<1).map(face=>({face,z:point(face.center)[2]})).sort((a,b)=>b.z-a.z);
      for (const entry of transparent) drawFace(entry.face);
      for (const guide of scene.guides??[]) drawGuide(guide);
      if (config.preset==="particle") for (const {sphere,position} of dots) drawSphere(sphere,position,true);
      target.context.putImageData(image,0,0);
      target.canvas.style.opacity=config.material.opacity;
    },
    destroy() {},
  };
}
