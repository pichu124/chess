import { Component, type ReactNode } from 'react'

export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="page narrow">
        <h1>Trang này gặp lỗi</h1>
        <p>Dữ liệu của bạn vẫn còn trên thiết bị. Tải lại trang để tiếp tục.</p>
        <button className="btn primary" onClick={() => window.location.reload()}>Tải lại trang</button>
      </div>
    )
  }
}
