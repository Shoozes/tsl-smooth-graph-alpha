// Screen-space widths stay legible as the camera moves. The same strip
// widens at the arrowhead so direction adds no per-edge objects or draws.
export const edgeVertex = `
attribute vec3 startPoint, endPoint;
attribute vec4 tint;
attribute vec4 style;
uniform vec2 viewport;
varying vec4 ink;
varying vec4 edge;
varying float arrow;
void main(){
 vec4 a=projectionMatrix*modelViewMatrix*vec4(startPoint,1.);
 vec4 b=projectionMatrix*modelViewMatrix*vec4(endPoint,1.);
 vec2 v=(b.xy/b.w-a.xy/a.w)*viewport*.5;
 float d=max(length(v),.001);
 float extent=max(style.x*.5+.8,style.y*.48);
 vec4 p=mix(a,b,position.x);
 p.xy+=vec2(-v.y,v.x)/d*position.y*extent*2./viewport*p.w;
 gl_Position=(a.w<=0.||b.w<=0.)?vec4(2.,2.,2.,1.):p;
 ink=tint;
 edge=vec4(position.y*extent,style.x*.5,mix(style.z,style.w,position.x),style.y);
 arrow=d;
}`;
export const edgeFragment = `
varying vec4 ink;
varying vec4 edge;
varying float arrow;
void main(){
 float head=edge.w;
 float delta=(.78-edge.z)*arrow/max(fwidth(edge.z)*arrow,.001);
 float width=edge.y;
 if(delta>=0. && delta<head)width=max(width,delta*.43);
 float alpha=1.-smoothstep(width-.65,width+.65,abs(edge.x));
 gl_FragColor=vec4(ink.rgb,ink.a*alpha);
 #include <colorspace_fragment>
}`;
export const pointVertex = `
attribute vec4 tint;
attribute vec2 marker;
uniform float pixelRatio;
varying vec4 ink;
varying float shape;
void main(){
 gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
 gl_PointSize=max(1.,marker.x*pixelRatio*4.);
 ink=tint;shape=marker.y;
}`;
export const pointFragment = `
varying vec4 ink;
varying float shape;
void main(){
 vec2 q=(gl_PointCoord-.5)*4.;
 float r=length(q), d=r;
 if(shape>0.5 && shape<1.5)d=abs(q.x)+abs(q.y);
 if(shape>1.5 && shape<2.5)d=max(abs(q.x),abs(q.y));
 if(shape>2.5 && shape<3.5)d=abs(r-.81)+.81;
 if(shape>3.5)d=max(abs(q.y),.866*abs(q.x)+.5*abs(q.y));
 float aa=max(fwidth(d),.025);
 float core=1.-smoothstep(1.-aa,1.+aa,d);
 float halo=.34*exp(-3.6*abs(d-1.))*(1.-smoothstep(1.1,2.,r));
 vec3 color=ink.rgb*(.65+.52*(1.-q.y));
 color+=.33*pow(max(0.,1.-length(q+vec2(.23,.37))),5.);
 gl_FragColor=vec4(mix(ink.rgb,color,core),ink.a*max(core,halo));
 #include <colorspace_fragment>
}`;
