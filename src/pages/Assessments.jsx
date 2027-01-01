import { useState } from 'react'
import { ClipboardCheck, Info } from 'lucide-react'
import PageHeader from '../components/common/PageHeader'
import Button from '../components/common/Button'

export default function Assessments() {
  const [topics, setTopics] = useState('')
  const [activities, setActivities] = useState('')
  return <><PageHeader eyebrow="TEACHING & LEARNING" title="Weekly assessments" description="Prepare a weekly assessment outline for a batch." actions={<span className="status-pill status-neutral">NOT ACTIVE</span>} />
    <div className="assessment-notice"><Info size={17} /><span>Assessment submission is not enabled in Phase 1. This page is a layout preview; nothing entered here is saved.</span></div>
    <section className="panel assessment-form"><div className="panel-heading"><div><span className="eyebrow">ASSESSMENT SETUP</span><h2>Assessment details</h2></div><span className="status-pill status-blue">PREVIEW</span></div>
      <div className="assessment-fields"><label className="field-block"><span>Batch</span><select defaultValue="" disabled><option value="">No batches connected</option></select></label><label className="field-block"><span>Week</span><select defaultValue="" disabled><option value="">Select a week</option></select></label></div>
      <label className="field-block"><span>Topics covered</span><textarea value={topics} onChange={(event) => setTopics(event.target.value)} placeholder="List the topics covered this week…" rows="3" /></label>
      <label className="field-block"><span>Practical activities</span><textarea value={activities} onChange={(event) => setActivities(event.target.value)} placeholder="Describe practical work or exercises…" rows="3" /></label>
      <div className="student-table-placeholder"><div className="table-placeholder-head"><b>Student assessment</b><span>Score · feedback · attendance</span></div><div className="table-placeholder-body"><ClipboardCheck size={19} /><span>Student rows will load after portal integration.</span></div></div>
      <div className="assessment-submit-row"><small>Draft fields are local only and will be cleared when you leave.</small><Button type="button" disabled title="Assessment submission will be available in a future phase">Submit assessment</Button></div>
    </section>
  </>
}
