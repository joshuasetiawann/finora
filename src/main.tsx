import React from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { isNative } from './native'
import './styles.css'
if (isNative) document.documentElement.dataset.native = 'true'
createRoot(document.getElementById('root')!).render(<React.StrictMode><App /></React.StrictMode>)
