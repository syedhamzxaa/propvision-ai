import { useEffect } from 'react'

/** Sets the browser tab title for a page ("<title> · PropVision AI"). */
export function useTitle(title: string | null | undefined) {
  useEffect(() => {
    if (title) document.title = `${title} · PropVision AI`
  }, [title])
}
