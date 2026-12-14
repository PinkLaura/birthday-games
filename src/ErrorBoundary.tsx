import { Component, type ReactNode } from 'react'
import { StuckHelp } from './views/Guest'

// Qualunque errore imprevisto: invece della pagina bianca, istruzioni e "Riprova".
export default class ErrorBoundary extends Component<{ children: ReactNode }, { error: boolean }> {
  state = { error: false }
  static getDerivedStateFromError() {
    return { error: true }
  }
  componentDidCatch(e: unknown) {
    console.error(e)
  }
  render() {
    return this.state.error ? <StuckHelp /> : this.props.children
  }
}
