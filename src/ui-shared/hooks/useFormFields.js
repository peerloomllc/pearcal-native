import { useRef, useState } from 'react'
import { hiddenFields, visibleFields } from '../lib/formFields.js'

// Which event form fields to draw: { shown(key), more, showAll }. `more` is true
// while something is hidden.
export function useFormFields (profile, filled) {
  const [all, setAll] = useState(false)
  const seen = useRef(null)
  seen.current ??= new Set()
  return { ...visibleFields(hiddenFields(profile), filled, seen.current, all), showAll: () => setAll(true) }
}
