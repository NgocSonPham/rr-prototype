"use client"

import { useRef } from "react"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogTrigger,
  DialogContent,
  DialogClose,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog"

export function CancelAnalysis({ onCancel }: { onCancel: () => void }) {
  const triggerRef = useRef<HTMLButtonElement>(null)
  const keepAnalyzingRef = useRef<HTMLButtonElement>(null)

  return (
    <Dialog>
      <DialogTrigger asChild>
        <button ref={triggerRef} type="button">
          Cancel analysis
        </button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          keepAnalyzingRef.current?.focus()
        }}
        onCloseAutoFocus={(event) => {
          if (!triggerRef.current?.isConnected) {
            event.preventDefault()
          }
        }}
      >
        <DialogHeader>
          <DialogTitle>Cancel analysis?</DialogTitle>
          <DialogDescription>
            Your analysis is still in progress. Your sources will be kept, but
            you’ll need to run the analysis again.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose asChild>
            <Button ref={keepAnalyzingRef} variant="outline" type="button">
              Keep analyzing
            </Button>
          </DialogClose>
          <Button variant="destructive" type="button" onClick={onCancel}>
            Cancel analysis
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
