import {createContext,useContext,useEffect,useRef,useState,type ReactNode} from 'react';
import {AccessibilityInfo,Animated,AppState,Easing,StyleSheet,View,type ViewStyle} from 'react-native';
import type {Bucket} from '../shared/model';
import {Glyph,SPINNER_FRAMES,SpinnerStrip} from './icons';
import {web,type Palette} from './theme';

// Shared foreground/accessibility subscriptions; loops do not install listeners per task.
const MotionContext=createContext(false);
/** True when loops may run: foreground, sync not paused, and the user has not asked for reduced motion. */
export const useMotionEnabled=()=>useContext(MotionContext);
/** 网页端能立刻读到系统设置，首帧就用真实值；手机端只能异步问，先按减少动态效果处理。 */
const reducedNow=()=>web&&typeof matchMedia==='function'?matchMedia('(prefers-reduced-motion: reduce)').matches:true;
export function MotionProvider({children,enabled=true}:{children:ReactNode;enabled?:boolean}){
  const [reduced,setReduced]=useState(reducedNow),[foreground,setForeground]=useState(AppState.currentState!=='background'&&AppState.currentState!=='inactive');
  useEffect(()=>{let alive=true;void AccessibilityInfo.isReduceMotionEnabled().then(value=>{if(alive)setReduced(value);}).catch(()=>{});const reduce=AccessibilityInfo.addEventListener('reduceMotionChanged',setReduced);const app=AppState.addEventListener('change',value=>setForeground(value==='active'));return()=>{alive=false;reduce.remove();app.remove();};},[]);
  return <MotionContext.Provider value={enabled&&foreground&&!reduced}>{children}</MotionContext.Provider>;
}
const css=(web?StyleSheet.create({
  spin:{animationKeyframes:[{'0%':{transform:'translateX(0)'},'100%':{transform:'translateX(-100%)'}}],animationDuration:'1.1s',animationIterationCount:'infinite',animationTimingFunction:`steps(${SPINNER_FRAMES}, end)`},
  ripple:{animationKeyframes:[{'0%':{transform:'scale(.8)',opacity:.45},'85%':{transform:'scale(1.9)',opacity:0},'100%':{transform:'scale(1.9)',opacity:0}}],animationDuration:'1.9s',animationIterationCount:'infinite',animationTimingFunction:'ease-out'},
  sweep:{animationKeyframes:[{'0%':{transform:'translateX(-110%)'},'100%':{transform:'translateX(390%)'}}],animationDuration:'1.8s',animationIterationCount:'infinite',animationTimingFunction:'ease-in-out'},
  flash:{animationKeyframes:[{'0%':{opacity:.2},'100%':{opacity:0}}],animationDuration:'1.3s',animationFillMode:'forwards',animationTimingFunction:'ease-out'},
  pop:{animationKeyframes:[{'0%':{transform:'scale(1.22)'},'55%':{transform:'scale(.97)'},'100%':{transform:'scale(1)'}}],animationDuration:'.4s',animationTimingFunction:'ease-out'},
} as never):{}) as Record<'spin'|'ripple'|'sweep'|'flash'|'pop',ViewStyle>;
function useCycle(duration:number,active:boolean){
  const value=useRef(new Animated.Value(0)).current;
  useEffect(()=>{if(web||!active){value.setValue(0);return;}const animation=Animated.loop(Animated.timing(value,{toValue:1,duration,easing:Easing.linear,useNativeDriver:true,isInteraction:false}));animation.start();return()=>animation.stop();},[active,duration,value]);
  return value;
}
/** 状态标记。运行中是命令行转圈；`attention` 只给侧栏计数用，待你处理时带一圈扩散，列表行内保持安静。 */
export function StatusMotion({bucket,color,p,size=14,attention=false}:{bucket:Bucket;color:string;p:Palette;size?:number;attention?:boolean}){
  const active=useContext(MotionContext),running=bucket==='running',ripple=attention&&active&&(bucket==='decision'||bucket==='action');
  const progress=useCycle(running?1100:1900,active&&(running||ripple));
  const halo:ViewStyle={position:'absolute',width:size,height:size,borderRadius:size,backgroundColor:color};
  return <View testID={`motion-${bucket}`} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{width:size,height:size,flexShrink:0,overflow:running?'hidden':'visible'}}>
    {ripple&&(web?<View testID="attention-ripple" style={[halo,css.ripple]}/>:<Animated.View style={[halo,{opacity:progress.interpolate({inputRange:[0,1],outputRange:[.45,0]}),transform:[{scale:progress.interpolate({inputRange:[0,1],outputRange:[.8,1.9]})}]}]}/>)}
    {!running?<Glyph mark={bucket} color={color} cut={p.bg} size={size}/>:web?<View testID="running-spinner" style={[{width:size*SPINNER_FRAMES,height:size},active?css.spin:null]}><SpinnerStrip color={color} size={size}/></View>
      :<Animated.View style={{width:size,height:size,borderRadius:size,borderWidth:2,borderColor:color,borderTopColor:'transparent',transform:[{rotate:progress.interpolate({inputRange:[0,1],outputRange:['0deg','360deg']})}]}}/>}
  </View>;
}
/** 运行中的行用底边扫光代替分隔线。 */
export function ActivityTrack({color,background}:{color:string;background:string}){
  const active=useContext(MotionContext),progress=useCycle(1800,active),[width,setWidth]=useState(0);
  const segment:ViewStyle={height:1.5,width:'28%',backgroundColor:color};
  return <View testID="activity-track" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" onLayout={e=>setWidth(e.nativeEvent.layout.width)} style={{height:1.5,overflow:'hidden',backgroundColor:background}}>
    {web?<View style={[segment,active?css.sweep:null]}/>:<Animated.View style={[segment,{transform:[{translateX:active?progress.interpolate({inputRange:[0,1],outputRange:[-.28*width,width]}):0}]}]}/>}
  </View>;
}
/** Effects follow semantic values, never poll timestamps. Initial loads stay quiet. */
function useChange(signal:string){const previous=useRef(signal),[change,setChange]=useState(0);useEffect(()=>{if(signal!==previous.current){previous.current=signal;setChange(n=>n+1);}},[signal]);return change;}
export function ChangeFlash({signal,color}:{signal:string;color:string}){
  const change=useChange(signal),active=useContext(MotionContext),value=useRef(new Animated.Value(0)).current;
  useEffect(()=>{if(web||!active||!change)return;value.setValue(.2);const effect=Animated.timing(value,{toValue:0,duration:1300,useNativeDriver:true,isInteraction:false});effect.start();return()=>effect.stop();},[change,active,value]);
  if(!active||!change)return null;
  const style:ViewStyle={position:'absolute',top:0,right:0,bottom:0,left:0,backgroundColor:color,pointerEvents:'none'};
  return web?<View key={change} testID="change-flash" style={[style,css.flash]}/>:<Animated.View style={[style,{opacity:value}]}/>;
}
export function CountMotion({value,children}:{value:number;children:ReactNode}){
  const change=useChange(String(value)),active=useContext(MotionContext),scale=useRef(new Animated.Value(1)).current;
  useEffect(()=>{if(web||!active||!change)return;scale.setValue(1.22);const effect=Animated.spring(scale,{toValue:1,tension:140,friction:8,useNativeDriver:true,isInteraction:false});effect.start();return()=>effect.stop();},[change,active,scale]);
  return web?<View key={change} testID="count-motion" style={active&&change?css.pop:undefined}>{children}</View>:<Animated.View style={{transform:[{scale:active?scale:1}]}}>{children}</Animated.View>;
}
