import { useEffect, useState } from 'react';
import { ArrowUpRight, FolderOpen, Lightbulb, Plus, Settings, Presentation } from 'lucide-react';
import { useNavigation } from '../../store/navigation';
import { fileDialog, openBoard, openPdf, useWorkspace } from '../../store/workspace';
import { Cover } from '../pdf/Cover';
import styles from './Home.module.css';

const tips = ['Keep one idea per board.', 'Give every board a title you can find later.',
  'Highlight only the key terms.', 'Redraw diagrams from memory.', 'Review your notes the same day.'];

function Illustration({paper=false}:{paper?:boolean}){
  return <svg width="196" height="134" viewBox="0 0 196 134" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
    <g transform={paper?'rotate(8 98 68)':'rotate(-6 98 68)'} strokeWidth="1.6">
      {paper ? <>
        <rect x="60" y="14" width="82" height="106" rx="6" fill="#dae6ff" stroke="#abc5f9" transform="rotate(5 100 65)"/>
        <path d="M57 9H115L136 30V112Q136 117 130 117H57Q51 117 51 111V15Q51 9 57 9Z" fill="#fff" stroke="#93b3f5"/>
        <path d="M115 10V25Q115 30 120 30H135" fill="#e7efff" stroke="#93b3f5"/>
        <path d="M65 30H95" stroke="#2563eb" strokeWidth="5"/>
        <path d="M65 46H120M65 55H120M65 64H103M65 83H120M65 92H111M65 101H97" stroke="#c1cadd" strokeWidth="3"/>
        <path d="M64 56L106 54" stroke="#feda36" strokeOpacity=".64" strokeWidth="8"/>
      </> : <>
        <rect x="24" y="22" width="145" height="92" rx="9" fill="#dce9ff" stroke="#a2bffa"/>
        <rect x="20" y="16" width="145" height="92" rx="9" fill="#fff" stroke="#91b3f9"/>
        <path d="M36 91H147M48 34V98" stroke="#bac6da"/>
        <path d="M43 78C52 107 66 33 85 46S95 112 132 40M119 44L133 38L133 52" stroke="#2563eb" strokeWidth="3.4"/>
        <path d="M66 96L101 94" stroke="#f9dc47" strokeWidth="6"/>
        <path d="M130 100L135 85L171 52Q177 49 180 60L144 97Z" stroke="#194bba" fill="#5285f6"/>
        <path d="M135 85L144 97L130 100Z" fill="#fff" stroke="#194bba"/>
      </>}
    </g>
  </svg>;
}

export function Home(){
  const go=useNavigation(s=>s.go);
  const {library,busy,ready}=useWorkspace();
  const boards=library.boards.slice().sort((a,b)=>b.updated-a.updated).slice(0,4);
  const pdfs=library.pdfs.slice().sort((a,b)=>b.updated-a.updated).slice(0,2);
  const [tip,setTip]=useState(0);
  useEffect(()=>{
    const interval=setInterval(()=>setTip(i=>(i+1)%tips.length),15000);
    return ()=>clearInterval(interval);
  },[]);
  const create=()=>void openBoard(undefined,true);
  const add=()=>void fileDialog({type:'pdf-add'});
  return <div className={styles.page}>
    <section className={styles.hero} aria-labelledby="home-heading">
      <div><h1 id="home-heading">Welcome<span>!</span></h1>
        <p><Lightbulb size={18}/><span key={tip}>{tips[tip]}</span></p>
      </div>
      <nav aria-label="Home shortcuts">
        <button onClick={()=>go('files')}><FolderOpen/>Files</button>
        <button onClick={()=>go('settings')}><Settings/>Settings</button>
      </nav>
    </section>
    <div className={styles.recents}>
      <section aria-labelledby="recent-boards">
        <header><h2 id="recent-boards">Recent Boards</h2>
          {!!boards.length && <button disabled={!ready||busy} onClick={create}><Plus/>New board</button>}</header>
        {boards.length ? <div className={styles.boards}>{boards.map(board=>
          <button className={styles.tile} key={board.id} disabled={busy} onClick={()=>void openBoard(board.id)}>
            <span className={styles.ink}>{board.thumbnail?<img src={board.thumbnail} alt=""/>:<Presentation/>}</span>
            <strong title={board.name}>{board.name}</strong>
          </button>)}</div> :
          <button className={styles.empty} disabled={!ready||busy} onClick={create}>
            <Illustration/><strong>New board <ArrowUpRight/></strong>
          </button>}
      </section>
      <section aria-labelledby="recent-pdfs">
        <header><h2 id="recent-pdfs">Recent PDFs</h2>
          {!!pdfs.length && <button disabled={!ready||busy} onClick={add}><Plus/>Add PDF</button>}</header>
        {pdfs.length ? <div className={styles.pdfs}>{pdfs.map(pdf=>
          <button key={pdf.id} className={styles.tile} onClick={()=>openPdf(pdf.id)}>
            <Cover id={pdf.id}/><strong title={pdf.name}>{pdf.name}</strong>
            <small>{pdf.pages?'Page '+pdf.page+' of '+pdf.pages:'PDF'}</small>
          </button>)}</div> :
          <button className={styles.empty} disabled={!ready||busy} onClick={add}>
            <Illustration paper/><strong>Add PDF <ArrowUpRight/></strong>
          </button>}
      </section>
    </div>
  </div>;
}
