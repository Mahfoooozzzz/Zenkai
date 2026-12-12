import { useEffect, useRef, useState } from 'react'
import { Film, ImagePlus, Loader2, ShieldAlert, Smile, X } from 'lucide-react'
import { Avatar } from '../Avatar'
import { EmojiPicker } from '../EmojiPicker'
import { Button } from '../ui/button'
import { Dialog, DialogContent, DialogTitle } from '../ui/dialog'
import { createHubPost, uploadHubImage, type HubPost } from '../../lib/hub'
import { toast } from '../../lib/toast'
import { useAuth } from '../../context/AuthContext'
import { isUserAdult } from '../../lib/ageGate'

const MAX_FILES = 4

export function Composer({
  open,
  onOpenChange,
  me,
  onPublished,
}: {
  open: boolean
  onOpenChange: (v: boolean) => void
  me: { name: string; avatar: string | null; frame: string | null }
  onPublished: (post: HubPost) => void
}) {
  const { user } = useAuth()
  const adult = isUserAdult(user)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [anime, setAnime] = useState('')
  const [episode, setEpisode] = useState('')
  const [animeOpen, setAnimeOpen] = useState(false)
  const [isNsfw, setIsNsfw] = useState(false)
  const [files, setFiles] = useState<File[]>([])
  const [previews, setPreviews] = useState<string[]>([])
  const [emojiOpen, setEmojiOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => () => previews.forEach((u) => URL.revokeObjectURL(u)), [previews])

  const addFiles = (list: FileList | null) => {
    if (!list) return
    const next = [...files, ...Array.from(list)].slice(0, MAX_FILES)
    setFiles(next)
    setPreviews(next.map((f) => URL.createObjectURL(f)))
  }
  const removeFile = (i: number) => {
    const next = files.filter((_, k) => k !== i)
    setFiles(next)
    setPreviews(next.map((f) => URL.createObjectURL(f)))
  }

  async function publish() {
    const t = title.trim()
    if (!t || busy) return
    setBusy(true)
    try {
      const media: string[] = []
      for (const f of files) media.push(await uploadHubImage(f))
      const epNum = episode.trim() ? Math.max(1, Math.floor(Number(episode))) : null
      const created = await createHubPost({
        tag: '#Discussion',
        title: t,
        body: body.trim(),
        media,
        anime_title: anime.trim() || null,
        anime_episode: epNum && Number.isFinite(epNum) ? epNum : null,
        is_nsfw: adult && isNsfw,
      })
      if (!created) return void toast('Could not publish post', 'error')
      setTitle('')
      setBody('')
      setAnime('')
      setEpisode('')
      setAnimeOpen(false)
      setIsNsfw(false)
      setEmojiOpen(false)
      setFiles([])
      setPreviews([])
      onOpenChange(false)
      onPublished(created)
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Upload failed', 'error')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogTitle className="sr-only">Create post</DialogTitle>
        <div className="flex gap-3 overflow-y-auto px-5 pb-3 pt-5">
          <Avatar src={me.avatar} frame={me.frame} name={me.name} size={40} />
          <div className="min-w-0 flex-1">
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value.slice(0, 140))}
              placeholder="Give your post a title"
              autoFocus
              className="w-full bg-transparent text-lg font-bold tracking-tight outline-none placeholder:text-muted/60"
            />
            <textarea
              value={body}
              onChange={(e) => setBody(e.target.value.slice(0, 2000))}
              rows={4}
              placeholder="Share art, a theory, a review… use ||spoiler|| to hide spoilers"
              className="mt-2 block w-full resize-none bg-transparent text-[15px] leading-relaxed outline-none placeholder:text-muted/60"
            />
            {animeOpen && (
              <div className="mt-2 flex items-center gap-2 text-accent">
                <Film className="size-4 shrink-0" />
                <input
                  value={anime}
                  onChange={(e) => setAnime(e.target.value.slice(0, 140))}
                  placeholder="Anime or movie title"
                  className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none placeholder:text-muted/60"
                />
                <input
                  type="number"
                  min={1}
                  value={episode}
                  onChange={(e) => setEpisode(e.target.value.slice(0, 5))}
                  placeholder="Ep #"
                  className="w-16 rounded-lg border border-border/60 bg-background/60 px-2 py-1 text-xs font-semibold text-foreground outline-none placeholder:text-muted/60"
                />
              </div>
            )}
            {previews.length > 0 && (
              <div className="mt-3 grid grid-cols-4 gap-1.5">
                {previews.map((u, i) => (
                  <div key={u} className="group relative aspect-square overflow-hidden rounded-xl bg-card-2">
                    <img src={u} alt="" className="size-full object-cover" />
                    <button type="button" aria-label="Remove image" onClick={() => removeFile(i)} className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/70 text-white">
                      <X className="size-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
            {emojiOpen && (
              <div className="mt-3">
                <EmojiPicker inline onPick={(tok) => setBody((b) => `${b}${b && !b.endsWith(' ') ? ' ' : ''}${tok} `.slice(0, 2000))} onClose={() => setEmojiOpen(false)} />
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border/60 px-3 py-2.5">
          <div className="flex items-center">
            <Button variant="ghost" size="icon" aria-label="Add images" onClick={() => fileRef.current?.click()} disabled={files.length >= MAX_FILES} className="text-accent">
              <ImagePlus />
            </Button>
            <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => { addFiles(e.target.files); e.target.value = '' }} />
            <Button variant="ghost" size="icon" aria-label="Stickers and emoji" onClick={() => setEmojiOpen((v) => !v)} className={emojiOpen ? 'text-accent' : 'text-muted'}>
              <Smile />
            </Button>
            <Button variant="ghost" size="icon" aria-label="Tag anime or movie" onClick={() => setAnimeOpen((v) => !v)} className={animeOpen ? 'text-accent' : 'text-muted'}>
              <Film />
            </Button>
            {adult && (
              <button
                type="button"
                onClick={() => setIsNsfw((v) => !v)}
                className={`ml-1 inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-[11px] font-bold transition ${
                  isNsfw ? 'bg-rose-500/20 text-rose-400 ring-1 ring-rose-500/40' : 'text-muted hover:text-foreground'
                }`}
              >
                <ShieldAlert className="size-3" />
                18+
              </button>
            )}
            <span className="ml-2 text-xs tabular-nums text-muted">{files.length}/{MAX_FILES}</span>
          </div>
          <Button variant="accent" onClick={() => void publish()} disabled={!title.trim() || busy}>
            {busy && <Loader2 className="animate-spin" />}
            {busy ? 'Publishing' : 'Post'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
