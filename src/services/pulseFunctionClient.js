export async function fetchPulseFunction(
  functionName,
  currentUser,
  resourceName,
  request = fetch,
  requestOptions = {},
) {
  if (!currentUser) {
    const loadingResource = functionName === 'students' ? 'students' : resourceName
    throw new Error(`Sign in to TechFlex Pulse before loading ${loadingResource}.`)
  }

  const idToken = await currentUser.getIdToken(true)
  const headers = { Authorization: `Bearer ${idToken}` }
  const options = {
    method: requestOptions.method || 'GET',
    headers,
    credentials: 'same-origin',
  }
  if (requestOptions.body !== undefined) {
    headers['content-type'] = 'application/json'
    options.body = JSON.stringify(requestOptions.body)
  }
  let url = `/.netlify/functions/${functionName}`
  if (requestOptions.query && typeof requestOptions.query === 'object') {
    const params = new URLSearchParams()
    for (const [key, value] of Object.entries(requestOptions.query)) {
      if (value !== undefined && value !== null && String(value).trim() !== '') {
        params.set(key, String(value).trim())
      }
    }
    const queryString = params.toString()
    if (queryString) url = `${url}?${queryString}`
  }
  const response = await request(url, options)

  let result
  try {
    result = await response.json()
  } catch {
    throw new Error(`The ${resourceName} service returned an invalid response.`)
  }

  if (!response.ok) {
    throw new Error(result?.error || `Unable to load ${resourceName}. Please retry.`)
  }

  if (!result || typeof result !== 'object' || Array.isArray(result)) {
    throw new Error(`The ${resourceName} service returned an invalid response.`)
  }

  return result
}
