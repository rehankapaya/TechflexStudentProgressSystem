import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import toast from 'react-hot-toast'
import PageHeader from '../components/common/PageHeader'
import Loading from '../components/common/Loading'
import AssessmentEntryForm from '../components/assessments/AssessmentEntryForm'
import AssessmentPerformance from '../components/assessments/AssessmentPerformance'
import { fetchAssessmentDashboard, saveAssessment } from '../services/assessmentService'
import { fetchCoursesAndBatches } from '../services/catalogService'

const EMPTY_CATALOG = { courses: [], batches: [], statusWarnings: [], dataWarnings: [] }
const EMPTY_DASHBOARD = { assessments: [], results: [] }

export default function Assessments() {
  const [catalog, setCatalog] = useState(EMPTY_CATALOG)
  const [dashboard, setDashboard] = useState(EMPTY_DASHBOARD)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    setError('')
    try {
      const [sourceData, assessmentData] = await Promise.all([
        fetchCoursesAndBatches(),
        fetchAssessmentDashboard(),
      ])
      setCatalog(sourceData)
      setDashboard(assessmentData)
    } catch (requestError) {
      setError(requestError.message || 'Unable to load assessment data. Please retry.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    let active = true
    Promise.all([fetchCoursesAndBatches(), fetchAssessmentDashboard()])
      .then(([sourceData, assessmentData]) => {
        if (active) {
          setCatalog(sourceData)
          setDashboard(assessmentData)
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.message || 'Unable to load assessment data. Please retry.')
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => { active = false }
  }, [])

  async function createAssessment(payload) {
    setSaving(true)
    try {
      await saveAssessment(payload)
      toast.success('Assessment and student results saved.')
      try {
        setDashboard(await fetchAssessmentDashboard())
      } catch {
        toast.error('Assessment saved, but the performance view could not refresh. Use Refresh to retry.')
      }
    } catch (saveError) {
      toast.error(saveError.message || 'Unable to save the assessment. Please retry.')
      throw saveError
    } finally {
      setSaving(false)
    }
  }

  return <>
    <PageHeader
      eyebrow="TEACHING & LEARNING"
      title="Weekly assessments"
      description="Create a batch assessment, record student results, and review saved performance over time."
      actions={<button className="button button-secondary" type="button" onClick={load} disabled={loading || saving}>
        <RefreshCw size={15} className={loading ? 'spin' : ''} />Refresh
      </button>}
    />

    {error ? <section className="panel student-error" role="alert">
      <div className="empty-illustration"><AlertTriangle size={25} /></div>
      <h2>Assessment data could not be loaded</h2>
      <p>{error}</p>
      <button className="button button-primary" type="button" onClick={load} disabled={loading}>Try again</button>
    </section> : loading ? <Loading label="Loading assessments and batch roster…" /> : <>
      <AssessmentEntryForm catalog={catalog} saving={saving} onSubmit={createAssessment} />
      <AssessmentPerformance dashboard={dashboard} catalog={catalog} />
    </>}
  </>
}
