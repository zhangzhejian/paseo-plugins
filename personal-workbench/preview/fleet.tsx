import {useEffect,useState} from 'react';
import {View,Text} from 'react-native';
import {Screen} from '../client/screen';
import type {PluginScreenProps} from '@getpaseo/plugin/client';
import {previewColors} from './themes';
export function FleetPreview(){const [visible,setVisible]=useState(true);useEffect(()=>{const handler=(e:Event)=>setVisible((e as CustomEvent).detail);window.addEventListener('workbench:screen-visible',handler);return()=>window.removeEventListener('workbench:screen-visible',handler);},[]);return <View style={{flex:1}}><Text style={{paddingHorizontal:12,paddingVertical:4,fontSize:11,color:'#844500',backgroundColor:'#FFF0D6'}}>多主机集成预览 · 三台模拟主机，复用正式 Screen 与 RemoteReader</Text>{visible&&<Screen host={{id:'local',label:'本机'}} theme={{colors:previewColors} as PluginScreenProps['theme']} layout={{compact:false,platform:'web'}} params={Object.fromEntries(new URLSearchParams(location.search).has('usage')?[['view','tokens'],['at','1']]:[])} navigation={{openAgent:input=>{window.dispatchEvent(new CustomEvent('workbench:navigation',{detail:input}));},openWorkspace:input=>{window.dispatchEvent(new CustomEvent('workbench:navigation',{detail:input}));}}}/>}</View>;}
