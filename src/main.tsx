import { createRoot } from 'react-dom/client'
import '@fontsource-variable/baloo-2'
import '@fontsource/be-vietnam-pro/400.css'
import '@fontsource/be-vietnam-pro/600.css'
import 'chessground/assets/chessground.base.css'
import './styles.css'
import './pieces.css'
import { App } from './App'
import { watchMotion } from './lib/pace'

watchMotion()
createRoot(document.getElementById('root')!).render(<App />)
