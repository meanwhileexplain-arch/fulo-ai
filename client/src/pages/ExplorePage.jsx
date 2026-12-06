import React, { useState } from 'react'
import { api } from '../api.js'
import { uid } from '../store.js'

// Projects (+ Tasks view), Study mode, Canvas editor, scheduled tasks,
// custom GPTs / Skills in Explore — all in one file, driven by `tab`.
export default function ExplorePage({ tab = 'projects', onRequireAuth, toast, onStartChat, onStartStudy }) {
  const [projects, setProjects] = useState(() => JSON.parse(localStorage.getItem('fulo_projects') || '[]'))
  const [tasks, setTasks] = useState(() => JSON.parse(localStorage.getItem('fulo_tasks') || '[]'))
  const [projName, setProjName] = useState('')
  const [taskText, setTaskText] = useState('')
  const [taskWhen, setTaskWhen] = useState('')
  const [studyQ, setStudyQ] = useState('')
  const [canvas, setCanvas] = useState(() => localStorage.getItem('fulo_canvas') || '')
  const [activeProject, setActiveProject] = useState(null)

  const saveProjects = (v) => { setProjects(v); localStorage.setItem('fulo_projects', JSON.stringify(v)) }
  const saveTasks = (v) => { setTasks(v); localStorage.setItem('fulo_tasks', JSON.stringify(v)) }
  const addProject = () => {
    if (!projName.trim()) return; if (!onRequireAuth()) return
    const p = { id: uid(), name: projName.trim(), tasks: [] }; saveProjects([...projects, p]); setProjName('')
    api.createProject(p.name).catch(() => {})
  }
  const addTask = () => {
    if (!taskText.trim()) return; if (!onRequireAuth()) return
    const t = { id: uid(), text: taskText.trim(), when: taskWhen || 'Anytime', done: false, projectId: activeProject || null }
    saveTasks([...tasks, t]); setTaskText('')
    api.createTask(t).catch(() => {}); toast('Task scheduled.')
  }
  const study = () => {
    if (!studyQ.trim()) return
    if (!onRequireAuth()) return
    // A study plan is a real chat answer in study mode — not a canned
    // template. It opens a new chat and asks Fulo.AI for the plan.
    onStartStudy && onStartStudy(studyQ.trim())
  }
  const gpts = [
    { name: 'Rust Restoration Guide', desc: 'Step-by-step restoration plans for rusty cars, tools and machines.' },
    { name: 'Reborn Relics Writer', desc: 'Captions and hashtags for restoration videos.' },
    { name: 'Homework Helper', desc: 'Explains school topics simply, with examples.' },
  ]
  const skills = [
    { name: 'Web search', desc: 'Search the web for today\u2019s news and facts.' },
    { name: 'Image generation', desc: 'Create images from a description.' },
    { name: 'Same-face editing', desc: 'Edit a photo while keeping the same face.' },
  ]

  if (tab === 'tasks') return (
    <div className="center"><h1 className="page-head">Tasks</h1>
      <p style={{ color: 'var(--muted)' }}>Scheduled tasks — Fulo.AI reminds you when they are due.</p>
      <div style={{ display: 'flex', gap: 8 }}><input style={{ flex: 1, padding: 12, border: '1px solid var(--border)', borderRadius: 10 }} placeholder="New task…" value={taskText} onChange={e => setTaskText(e.target.value)} />
      <input type="datetime-local" value={taskWhen} onChange={e => setTaskWhen(e.target.value)} style={{ padding: 10, border: '1px solid var(--border)', borderRadius: 10 }} />
      <button className="btn dark" onClick={addTask}>Add</button></div>
      {tasks.length === 0 && <p style={{ color: 'var(--muted)', marginTop: 16 }}>No scheduled tasks yet.</p>}
      {tasks.map(t => <div key={t.id} className="card" style={{ display: 'flex', justifyContent: 'space-between' }}><span style={t.done ? { textDecoration: 'line-through', color: 'var(--muted)' } : {}}>{t.text} <small style={{ color: 'var(--muted)' }}>· {t.when}</small></span><button onClick={() => saveTasks(tasks.map(x => x.id === t.id ? { ...x, done: !x.done } : x))}>{t.done ? 'Undo' : 'Done'}</button></div>)}
    </div>
  )
  if (tab === 'study') return (
    <div className="center"><h1 className="page-head">Study mode</h1>
      <p style={{ color: 'var(--muted)' }}>Learn any topic with a plan, quiz questions and flashcards.</p>
      <input style={{ width: '100%', padding: 12, border: '1px solid var(--border)', borderRadius: 10 }} placeholder="What do you want to study?" value={studyQ} onChange={e => setStudyQ(e.target.value)} />
      <button className="btn dark" style={{ marginTop: 10 }} onClick={study}>Make a study plan</button>
    </div>
  )
  if (tab === 'canvas') return (
    <div className="center"><h1 className="page-head">Canvas</h1>
      <p style={{ color: 'var(--muted)' }}>Draft and edit long documents side by side with Fulo.AI.</p>
      <textarea value={canvas} onChange={e => { setCanvas(e.target.value); localStorage.setItem('fulo_canvas', e.target.value) }} rows={16} style={{ width: '100%', border: '1px solid var(--border)', borderRadius: 12, padding: 14 }} placeholder="Start writing…" />
      <p style={{ color: 'var(--muted)', fontSize: 13 }}>Saved automatically on this device.</p>
    </div>
  )
  if (tab === 'explore') return (
    <div className="center"><h1 className="page-head">Explore</h1>
      <h2>Custom GPTs</h2>
      {gpts.map(g => <button key={g.name} className="card" style={{ display: 'block', width: '100%', textAlign: 'left', cursor: 'pointer' }} onClick={() => { if (!onRequireAuth()) return; onStartChat && onStartChat(`I want to use ${g.name} — ${g.desc}`) }}><b>{g.name}</b><p style={{ color: 'var(--muted)', margin: '4px 0 0' }}>{g.desc}</p></button>)}
      <h2>Skills</h2>
      {skills.map(s => <button key={s.name} className="card" style={{ display: 'block', width: '100%', textAlign: 'left', cursor: 'pointer' }} onClick={() => { if (!onRequireAuth()) return; onStartChat && onStartChat(`Use the ${s.name} skill: ${s.desc}`) }}><b>{s.name}</b><p style={{ color: 'var(--muted)', margin: '4px 0 0' }}>{s.desc}</p></button>)}
    </div>
  )
  // default: projects
  return (
    <div className="center"><h1 className="page-head">Projects</h1>
      <p style={{ color: 'var(--muted)' }}>Group chats, files and tasks by project.</p>
      <div style={{ display: 'flex', gap: 8 }}><input style={{ flex: 1, padding: 12, border: '1px solid var(--border)', borderRadius: 10 }} placeholder="New project name…" value={projName} onChange={e => setProjName(e.target.value)} /><button className="btn dark" onClick={addProject}>Create project</button></div>
      {projects.length === 0 && <p style={{ color: 'var(--muted)', marginTop: 16 }}>No projects yet. Create one to get started.</p>}
      {projects.map(p => (
        <div key={p.id} className="card">
          <b>{p.name}</b>
          <h3 style={{ margin: '14px 0 6px' }}>Tasks in this project</h3>
          {tasks.filter(t => t.projectId === p.id).map(t => <div key={t.id}>• {t.text} <small style={{ color: 'var(--muted)' }}>({t.when})</small></div>)}
          {tasks.filter(t => t.projectId === p.id).length === 0 && <p style={{ color: 'var(--muted)' }}>No tasks in this project yet — add one from the Tasks page.</p>}
          <button className="btn" style={{ marginTop: 10 }} onClick={() => setActiveProject(p.id)}>Add a task here</button>
          {activeProject === p.id && <div style={{ display: 'flex', gap: 8, marginTop: 10 }}><input style={{ flex: 1, padding: 10, border: '1px solid var(--border)', borderRadius: 10 }} placeholder="Task…" value={taskText} onChange={e => setTaskText(e.target.value)} /><button className="btn dark" onClick={addTask}>Add</button></div>}
        </div>
      ))}
    </div>
  )
}
