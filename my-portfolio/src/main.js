import './style.css'
import { createExperience } from './webgl/sea/experience.js'

const canvas = document.querySelector('#webgl')

createExperience(canvas).catch((error) => {
  console.error(error)
  const loading = document.querySelector('#loading-text')
  if (loading) loading.textContent = '장면을 불러오지 못했습니다'
})
