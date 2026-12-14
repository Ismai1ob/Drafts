import { FolderOpen, SlidersHorizontal, PenLine, Info } from 'lucide-react';
import type { ReactNode } from 'react';
import { change, useSettings } from '../../store/settings';
import { report } from '../../store/workspace';
import styles from './Settings.module.css';

function Field({label, hint, children}: {label:string; hint:string; children:ReactNode}) {
  return <div className={styles.field}><h3>{label}</h3><p>{hint}</p>{children}</div>;
}

function Choice<T extends string>({label, value, options, select}: {
  label:string; value:T; options:[T,string][]; select:(next:T)=>void
}) {
  return <div className={styles.choices} role="group" aria-label={label}>
    {options.map(([id,text])=><button key={id} aria-pressed={id===value} onClick={()=>select(id)}>{text}</button>)}
  </div>;
}

function Slider({name, label, hint, min, max}: {
  name:'marker'|'opacity'|'eraser';label:string;hint:string;min:number;max:number
}) {
  const value = useSettings(s=>s.prefs[name]);
  return <Field label={label} hint={hint}><label className={styles.range}>
    <input aria-label={label} type="range" min={min} max={max} value={value}
      onChange={e=>change({[name]:e.currentTarget.valueAsNumber})}/>
    <output>{value}{name==='opacity'?'%':' px'}</output>
  </label></Field>;
}

export function Settings(){
  const {prefs:p,folder,version,error}=useSettings();
  return <div className={styles.page}>
    <h1 id="settings-heading">Settings</h1>
    {error && <p role="alert">{error} <button onClick={()=>change({})}>Retry</button></p>}
    <div className={styles.columns}>
      <section><h2><SlidersHorizontal/>General</h2>
        <Field label="Time format" hint="Choose how the clock displays time.">
          <Choice label="Time format" value={p.clock} options={[[ '12','12 hour'],['24','24 hour']]} select={clock=>change({clock})}/>
        </Field>
        <Field label="Theme" hint="Follow Windows or choose a theme.">
          <Choice label="Theme" value={p.theme} options={[[ 'light','Light'],['dark','Dark'],['system','System']]} select={theme=>change({theme})}/>
        </Field>
        <Field label="Animations" hint="Reduce movement between screens.">
          <Choice label="Animations" value={p.motion} options={[[ 'full','Full'],['reduced','Reduced']]} select={motion=>change({motion})}/>
        </Field>
      </section>
      <section><h2><PenLine/>Board</h2>
        <Field label="Background" hint="Choose a guide for your canvas.">
          <Choice label="Background" value={p.paper} options={[[ 'plain','Plain'],['dots','Dots'],['grid','Grid']]} select={paper=>change({paper})}/>
        </Field>
        <Slider name="marker" min={1} max={16} label="Marker thickness" hint="Set the starting width of your pen."/>
        <Slider name="opacity" min={10} max={80} label="Highlighter opacity" hint="Adjust the intensity of new highlights."/>
        <Slider name="eraser" min={6} max={100} label="Eraser size" hint="Set the diameter of the eraser."/>
      </section>
      <section><h2><Info/>About</h2>
        <Field label="Drafts" hint={'Version '+version+' for Windows'}>{null}</Field>
        <Field label="Data folder" hint={folder}>
          <button className={styles.folder} onClick={()=>void window.draftsDesktop.openFolder().catch(report)}><FolderOpen size={16}/>Open folder</button>
        </Field>
        <div className={styles.field}><h3>Keyboard shortcuts</h3>
          {[['Marker','M'],['Highlighter','H'],['Eraser','E'],['Pan','Space + drag'],['Undo','Ctrl + Z'],['Redo','Ctrl + Y'],['Zoom PDF','Ctrl + scroll']].map(([title,key])=>
            <div className={styles.key} key={key}>{title}<kbd>{key}</kbd></div>)}
        </div>
      </section>
    </div>
  </div>;
}
