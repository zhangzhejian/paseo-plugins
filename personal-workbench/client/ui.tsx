import {useEffect,useLayoutEffect,useRef,useState,type ReactNode,type RefObject} from 'react';
import {Pressable,ScrollView,Text,TextInput,View,type LayoutChangeEvent,type ViewStyle} from 'react-native';
import type {Bucket} from '../shared/model';
import {Icon,type IconName} from './icons';
import {mono,tone,type,web,type Palette} from './theme';

export const VERSION='0.9.0';
/** react-native-web 会额外给出悬停状态。 */
export type Press={pressed:boolean;hovered?:boolean};
/** 选中状态。react-native-web 不认 accessibilityState，要直接写 aria 属性；网页里的按钮用 aria-pressed。 */
export const selectedState=(on:boolean)=>(web?{'aria-pressed':on}:{'aria-selected':on}) as {'aria-selected'?:boolean};
export const sticky=(top=0)=>(web?{position:'sticky',top,zIndex:2}:{}) as ViewStyle;

/**
 * 量自己的宽度。网页端在首次绘制前就量好，否则会先按窄屏画一帧再跳成宽屏；
 * 被隐藏时宽度是 0，保留上次的值，重新显示时不用重排。
 */
export function useOwnWidth(ref:RefObject<View|null>){
 const [width,setWidth]=useState(0),keep=(next?:number)=>{if(next)setWidth(next);};
 useLayoutEffect(()=>{if(web)keep((ref.current as unknown as HTMLElement|null)?.offsetWidth);},[]);
 return [width,(event:LayoutChangeEvent)=>keep(event.nativeEvent.layout.width)] as const;
}

/** 滚动条、焦点框和选区跟随主题；作用范围限定在工作台自己的节点内。 */
export function Sheet({p,scope}:{p:Palette;scope:string}){
 if(!web)return null;
 return <style>{`
#${scope} *{scrollbar-width:thin;scrollbar-color:${p.strong} transparent}
#${scope} [role]:focus{outline:none}
#${scope} [role]:focus-visible{outline:2px solid ${p.ink};outline-offset:-2px;border-radius:5px}
#${scope} input,#${scope} textarea{outline:none}
#${scope} ::selection{background:${p.ink}2E}
#${scope} [data-testid="task-row"]{scroll-margin:36px 0 8px}
@media(prefers-reduced-motion:no-preference){#${scope} [role="button"],#${scope} [role="tab"],#${scope} [role="link"]{transition:background-color .12s,border-color .12s,opacity .12s}}
`}</style>;
}

export function Kbd({children,p}:{children:string;p:Palette}){
 return web?<View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{minWidth:18,height:18,paddingHorizontal:4,borderRadius:4,borderWidth:1,borderColor:p.strong,alignItems:'center',justifyContent:'center'}}><Text style={{...mono,fontSize:11,lineHeight:15,color:p.muted}}>{children}</Text></View>:null;
}
export function Hint({keys,text,p}:{keys:string[];text:string;p:Palette}){
 return <View style={{flexDirection:'row',alignItems:'center',gap:4}}>{keys.map(k=><Kbd key={k} p={p}>{k}</Kbd>)}<Text style={{...type.code,fontSize:11,color:p.muted,marginLeft:2}}>{text}</Text></View>;
}

type ButtonKind='primary'|'outline'|'ghost';
export function Button({label,text=label,icon,trailing,onPress,p,kind='outline',disabled=false,selected,expanded,small=false,role='button',keycap}:{
 label:string;text?:string;icon?:IconName;trailing?:IconName;onPress:()=>void;p:Palette;kind?:ButtonKind;disabled?:boolean;selected?:boolean;expanded?:boolean;small?:boolean;role?:'button'|'link';keycap?:string;
}){
 const primary=kind==='primary',ink=primary?p.onAccent:p.ink;
 return <Pressable accessibilityRole={role} accessibilityLabel={label} {...(selected===undefined||expanded!==undefined?{}:selectedState(selected))} aria-expanded={expanded} disabled={disabled} onPress={onPress}
  style={({pressed,hovered}:Press)=>({flexDirection:'row',alignItems:'center',alignSelf:'flex-start',maxWidth:'100%',gap:6,minHeight:small?26:32,paddingHorizontal:small?8:12,paddingVertical:small?3:5,borderRadius:6,borderWidth:1,
   borderColor:primary?p.accent:kind==='ghost'?'transparent':selected?p.ink:p.strong,backgroundColor:primary?p.accent:selected||pressed||hovered?p.raised:'transparent',opacity:disabled?.42:primary&&(pressed||hovered)?.86:1})}>
  {!!icon&&<Icon name={icon} color={primary?p.onAccent:p.sub} size={small?13:14}/>}
  <Text style={{color:ink,fontSize:small?12:13,lineHeight:18,fontWeight:'500',flexShrink:1}}>{text}</Text>
  {!!trailing&&<Icon name={trailing} color={primary?p.onAccent:p.muted} size={12}/>}
  {!!keycap&&<Kbd p={primary?{...p,strong:p.onAccent+'55',muted:p.onAccent}:p}>{keycap}</Kbd>}
 </Pressable>;
}
export function IconButton({label,icon,onPress,p,disabled=false,size=28,color}:{label:string;icon:IconName;onPress:()=>void;p:Palette;disabled?:boolean;size?:number;color?:string}){
 return <Pressable accessibilityRole="button" accessibilityLabel={label} disabled={disabled} onPress={onPress} hitSlop={6}
  style={({pressed,hovered}:Press)=>({width:size,height:size,borderRadius:6,alignItems:'center',justifyContent:'center',flexShrink:0,backgroundColor:pressed||hovered?p.raised:'transparent',opacity:disabled?.35:1})}><Icon name={icon} color={color??p.sub} size={15}/></Pressable>;
}
/** 搜索框：按 / 聚焦（由所在页面注册快捷键），Esc 清空。 */
export function SearchBox({input,label,placeholder,value,onChange,p,disabled=false}:{input:RefObject<TextInput|null>;label:string;placeholder:string;value:string;onChange:(text:string)=>void;p:Palette;disabled?:boolean}){
 const [focused,setFocused]=useState(false);
 return <View style={{flex:1,minWidth:0,height:32,flexDirection:'row',alignItems:'center',borderColor:focused?p.ink:p.line,borderWidth:1,borderRadius:7,paddingLeft:10,paddingRight:6}}>
  <Icon name="search" color={p.muted}/>
  <TextInput ref={input} editable={!disabled} accessibilityLabel={label} value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={p.muted} onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)}
   onKeyPress={e=>{if(e.nativeEvent.key==='Escape'){onChange('');input.current?.blur();}}} style={{flex:1,minWidth:0,color:p.ink,paddingVertical:4,paddingHorizontal:8,fontSize:13}}/>
  {value?<IconButton label="清空搜索" icon="close" onPress={()=>onChange('')} p={p} size={22} disabled={disabled}/>:!focused&&<Kbd p={p}>/</Kbd>}
 </View>;
}
/** 宽屏底部的状态栏：左边说明数据范围，右边是快捷键和版本。 */
export function StatusBar({text,p,children}:{text:string;p:Palette;children?:ReactNode}){
 return <View style={{flexDirection:'row',alignItems:'center',gap:14,height:28,paddingHorizontal:14,backgroundColor:p.panel,borderTopWidth:1,borderTopColor:p.line}}>
  <Text numberOfLines={1} style={{...type.code,fontSize:11,color:p.muted,flex:1,minWidth:0}}>{text}</Text>
  {web&&children}
  <Text style={{...type.code,fontSize:11,color:p.muted}}>个人工作台 {VERSION}</Text>
 </View>;
}
/** 分格面板里的一格：窗格之间只用细线分隔，自己不画边框和圆角。 */
export function Pane({title,note,right,p,children,flush=false,last=false,testID}:{title:string;note?:string;right?:ReactNode;p:Palette;children:ReactNode;flush?:boolean;last?:boolean;testID?:string}){
 return <View testID={testID} style={{borderBottomWidth:last?0:1,borderBottomColor:p.line,minWidth:0}}>
  <View style={{flexDirection:'row',alignItems:'center',gap:10,minHeight:42,paddingLeft:16,paddingRight:14,...(flush?{borderBottomWidth:1,borderBottomColor:p.line}:{})}}><Text accessibilityRole="header" style={{color:p.ink,fontSize:13,lineHeight:20,fontWeight:'600'}}>{title}</Text>{note?<Text numberOfLines={1} style={{...type.meta,color:p.muted,flex:1,minWidth:0}}>{note}</Text>:<View style={{flex:1}}/>}{!!right&&<View>{right}</View>}</View>
  <View style={flush?undefined:{paddingHorizontal:16,paddingBottom:16}}>{children}</View>
 </View>;
}
/** 数字格：标记和名称在上，大号数字在下，右下角补一句说明。同一排的格子之间用细线分开。 */
export function Counter({label,text,mark,note,index,columns,onPress,p,children,testID}:{label:string;text:string;mark:ReactNode;note?:string;index:number;columns:number;onPress:()=>void;p:Palette;children:ReactNode;testID?:string}){
 return <Pressable testID={testID} accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({pressed,hovered}:Press)=>({flexGrow:1,flexShrink:1,flexBasis:columns>2?'22%':'44%',minWidth:0,paddingHorizontal:columns>2?20:14,paddingVertical:13,gap:3,borderLeftWidth:index%columns?1:0,borderLeftColor:p.line,borderTopWidth:index>=columns?1:0,borderTopColor:p.line,backgroundColor:pressed||hovered?p.panel:'transparent'})}>
  <View style={{flexDirection:'row',alignItems:'center',gap:7}}>{mark}<Text numberOfLines={1} style={{color:p.sub,fontSize:13,lineHeight:18,flexShrink:1}}>{text}</Text></View>
  <View style={{flexDirection:'row',alignItems:'baseline',justifyContent:'space-between',gap:8}}>{children}{!!note&&<Text numberOfLines={1} style={{...type.meta,color:p.muted,flexShrink:1}}>{note}</Text>}</View>
 </Pressable>;
}
export const figure={fontSize:32,lineHeight:38,letterSpacing:-1,fontWeight:'500'} as const;
/** 可切换的筛选条件。 */
export function Chip({text,active=false,disabled=false,onPress,p,label=text}:{text:string;active?:boolean;disabled?:boolean;onPress:()=>void;p:Palette;label?:string}){
 return <Pressable accessibilityRole="button" accessibilityLabel={label} {...selectedState(active)} disabled={disabled} onPress={onPress}
  style={({pressed,hovered}:Press)=>({alignSelf:'flex-start',minHeight:26,justifyContent:'center',paddingHorizontal:9,paddingVertical:3,borderRadius:6,borderWidth:1,borderColor:active?p.ink:p.line,backgroundColor:active||pressed||hovered?p.raised:'transparent',opacity:disabled?.42:1})}><Text style={{color:active?p.ink:p.sub,fontSize:12,lineHeight:18,fontWeight:active?'600':'400'}}>{text}</Text></Pressable>;
}
/** 展开更多内容的一行；收起和展开共用同一位置。 */
export function Disclosure({label,text=label,open,onPress,p,children}:{label:string;text?:string;open:boolean;onPress:()=>void;p:Palette;children?:ReactNode}){
 return <View style={{borderTopWidth:1,borderTopColor:p.line}}>
  <Pressable accessibilityRole="button" accessibilityLabel={label} aria-expanded={open} onPress={onPress} style={({pressed,hovered}:Press)=>({flexDirection:'row',alignItems:'center',gap:8,minHeight:38,backgroundColor:pressed||hovered?p.panel:'transparent'})}>
   <Icon name={open?'down':'right'} color={p.muted} size={13}/><Text style={{color:p.sub,fontSize:13,lineHeight:20,fontWeight:'500'}}>{text}</Text>
  </Pressable>
  {open&&<View style={{paddingLeft:21,paddingBottom:16,gap:8}}>{children}</View>}
 </View>;
}
/** 小节标题：左侧文字，右侧可放数量或操作，下方细线由相邻内容自己画。 */
export function Section({title,count,p,children,right,gap=10}:{title:string;count?:number|string;p:Palette;children?:ReactNode;right?:ReactNode;gap?:number}){
 return <View style={{gap}}><View style={{flexDirection:'row',alignItems:'center',gap:8,minHeight:20}}><Text style={{color:p.sub,fontSize:12.5,lineHeight:18,fontWeight:'600'}}>{title}</Text>{count!==undefined&&<Text style={{...type.code,color:p.muted}}>{count}</Text>}<View style={{flex:1}}/>{right}</View>{children}</View>;
}
export function Notice({kind,p,alert=false,children}:{kind:Bucket;p:Palette;alert?:boolean;children:ReactNode}){
 const c=tone(kind,p);
 return <View style={{flexDirection:'row',alignItems:'flex-start',gap:8,backgroundColor:c.wash,borderRadius:6,paddingHorizontal:12,paddingVertical:9}}><View style={{paddingTop:3}}><Icon name="alert" color={c.mark} size={14}/></View><Text accessibilityRole={alert?'alert':undefined} style={{flex:1,minWidth:0,color:c.text,...type.body}}>{children}</Text></View>;
}
export function Empty({title,note,p,children}:{title:string;note?:string;p:Palette;children?:ReactNode}){
 return <View style={{paddingVertical:56,paddingHorizontal:24,gap:6,alignItems:'center'}}><Text style={{color:p.ink,...type.heading,textAlign:'center'}}>{title}</Text>{!!note&&<Text style={{color:p.muted,...type.meta,textAlign:'center',maxWidth:360}}>{note}</Text>}{children}</View>;
}
export function Tag({text,p,color,wash}:{text:string;p:Palette;color?:string;wash?:string}){
 return <View style={{alignSelf:'flex-start',borderRadius:4,paddingHorizontal:6,paddingVertical:1,backgroundColor:wash??p.raised}}><Text style={{fontSize:11,lineHeight:16,fontWeight:'600',color:color??p.sub}}>{text}</Text></View>;
}
/** 标记列 + 内容列，全部清单共用同一条左对齐线。 */
export function Line({mark,children,gap=9}:{mark:ReactNode;children:ReactNode;gap?:number}){
 return <View style={{flexDirection:'row',alignItems:'flex-start',gap}}><View style={{width:14,height:21,alignItems:'center',justifyContent:'center'}}>{mark}</View><View style={{flex:1,minWidth:0,gap:2}}>{children}</View></View>;
}
export function Segmented<K extends string>({items,value,onChange,p}:{items:readonly {key:K;text:string;label?:string;icon?:IconName}[];value:K;onChange:(key:K)=>void;p:Palette}){
 return <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{flexGrow:0,flexShrink:1,minWidth:0}} contentContainerStyle={{flexDirection:'row',padding:2,gap:2,borderRadius:7,borderWidth:1,borderColor:p.line,backgroundColor:p.panel}}>
  {items.map(({key,text,label=text,icon})=>{const on=key===value;return <Pressable key={key} accessibilityRole="tab" accessibilityLabel={label} aria-selected={on} onPress={()=>onChange(key)}
   style={({pressed,hovered}:Press)=>({flexDirection:'row',alignItems:'center',gap:6,height:26,paddingHorizontal:10,borderRadius:5,backgroundColor:on?p.raised:'transparent',opacity:!on&&(pressed||hovered)?.75:1})}>
   {!!icon&&<Icon name={icon} color={on?p.ink:p.muted} size={14}/>}<Text style={{color:on?p.ink:p.muted,fontSize:13,lineHeight:18,fontWeight:on?'600':'400'}}>{text}</Text>
  </Pressable>;})}
 </ScrollView>;
}
/** 侧栏一行：标记、名称、右对齐数量。 */
export function NavRow({label,text,mark,count,active,onPress,p,children,dim=false,disabled=false}:{label:string;text:string;mark?:ReactNode;count?:number;active:boolean;onPress:()=>void;p:Palette;children?:ReactNode;dim?:boolean;disabled?:boolean}){
 return <Pressable accessibilityRole="button" accessibilityLabel={label} {...selectedState(active)} disabled={disabled} onPress={onPress} style={({pressed,hovered}:Press)=>({flexDirection:'row',alignItems:'center',gap:9,height:30,paddingHorizontal:10,borderRadius:6,backgroundColor:active?p.raised:pressed||hovered?p.line:'transparent'})}>
  {mark!==undefined&&<View style={{width:14,alignItems:'center'}}>{mark}</View>}
  <Text numberOfLines={1} style={{flex:1,minWidth:0,color:active?p.ink:dim?p.muted:p.sub,fontSize:13,lineHeight:18,fontWeight:active?'600':'400'}}>{text}</Text>
  {children??(count!==undefined&&<Text style={{...type.code,color:count?active?p.ink:p.sub:p.faint}}>{count}</Text>)}
 </Pressable>;
}
export function NavTitle({children,p}:{children:string;p:Palette}){return <Text style={{fontSize:11.5,lineHeight:16,color:p.muted,fontWeight:'500',paddingHorizontal:10,paddingTop:16,paddingBottom:5}}>{children}</Text>;}

/** 设备连接状态用的小圆点；离线为空心。 */
export const Dot=({color,hollow=false,size=7}:{color:string;hollow?:boolean;size?:number})=><View style={{width:size,height:size,borderRadius:size/2,flexShrink:0,...(hollow?{borderWidth:1.5,borderColor:color}:{backgroundColor:color})}}/>;

/** 一条横向占比条，段间留 2px。 */
export function Stack({parts,p,height=6}:{parts:{value:number;color:string}[];p:Palette;height?:number}){
 const shown=parts.filter(x=>x.value>0);
 return <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{flexDirection:'row',gap:2,height}}>{shown.length?shown.map((x,i)=><View key={i} style={{flex:x.value,minWidth:3,borderRadius:2,backgroundColor:x.color}}/>):<View style={{flex:1,borderRadius:2,backgroundColor:p.line}}/>}</View>;
}

const typing=(target:EventTarget|null)=>{const el=target as HTMLElement|null;return !!el&&(el.isContentEditable||/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));};
/** 单键快捷键。只在工作台可见、没有被别的页面盖住，也不在输入文字时生效。 */
export function useHotkeys(root:RefObject<View|null>,keys:Record<string,(()=>void)|undefined>){
 const latest=useRef(keys);latest.current=keys;
 useEffect(()=>{
  if(!web)return;
  const onKey=(event:KeyboardEvent)=>{
   const run=latest.current[event.key.length===1?event.key.toLowerCase():event.key];
   if(!run||event.defaultPrevented||event.metaKey||event.ctrlKey||event.altKey||typing(event.target))return;
   const node=root.current as unknown as HTMLElement|null,box=node?.getBoundingClientRect();
   if(!node||!box?.width||!box.height)return;
   const top=document.elementFromPoint(box.left+box.width/2,box.top+box.height/2);
   if(!top||!node.contains(top))return;
   event.preventDefault();run();
  };
  document.addEventListener('keydown',onKey);
  return()=>document.removeEventListener('keydown',onKey);
 },[root]);
}
