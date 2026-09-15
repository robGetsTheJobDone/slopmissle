/**
 * The starter project.
 *
 * Deliberately small and representative rather than impressive: people
 * reproduce a starter's shape even when told it is flawed, so it teaches the
 * schema whether or not that is the intention. One of each core concept, and
 * it must compile and fit on a screen.
 */
export const starterSource = `app Notes identity "app.notes"

designToken Ink { role "body.foreground" category color light "#16181d" dark "#f4f6fb" }
designToken Canvas { role "surface.canvas" category color light "#ffffff" dark "#0b0e14" }
designToken Gap { role "layout.spacing" category spacing light 12 dark 12 }

capability ManageNotes identity "capability.notes.manage"

identity Author identity "identity.author" {
  claim email: string
}

role Writer identity "role.writer" {
  grants ManageNotes
}

entity Note identity "entity.note" {
  headline: string required identity "field.note.headline"
  body: string required identity "field.note.body"
  pinned: boolean required identity "field.note.pinned"
}

invariant NoteNeedsHeading identity "invariant.note.headline" {
  on Note.headline
  check notEmpty
  message "Every note needs a headline"
}

persistence Store identity "persistence.store" {
  stores Note
  consistency transactional
}

type NoteCard identity "type.note-card" = object {
  id: string
  headline: string
  body: string
  pinned: boolean
}

query ListNotes identity "query.notes.list" (): page<NoteCard> {
  requires ManageNotes
  from Note as note
  order by note.headline ascending
  limit 50
  offset 0
  select {
    id: note.id
    headline: note.headline
    body: note.body
    pinned: note.pinned
  }
}

event NoteAdded identity "event.note.added" {
  id: string required
}

mutation AddNote identity "mutation.note.add" (headline: string, body: string): string {
  requires ManageNotes
  transaction {
    assert headline != "" message "Every note needs a headline"
    let note = create Note {
      headline: headline
      body: body
      pinned: false
    }
    emit NoteAdded { id: note.id }
    return note.id
  }
}

action WriteNote identity "action.note.write" {
  invokes AddNote
}

subscription NoteUpdates identity "subscription.note.updates" {
  on NoteAdded
}

serverState Notes identity "server-state.notes" {
  query ListNotes
  refreshOn NoteUpdates
}

policy WritersManageNotes identity "policy.writers" {
  principal Author
  role Writer
  authorizes ListNotes, AddNote
}

view NoteBoard identity "view.notes.board" {
  title "Notes"
  data Notes
  stack vertical gap 12 style "page" {
    text "Notes" style "title" emphasis high
    repeat note in data.items {
      stack vertical gap 4 padding 12 style "card" {
        text note.headline style "headline" emphasis high
        text note.body style "body"
      }
    }
    button "Add a note" style "primary" {
      dispatch WriteNote(headline: "Untitled", body: "")
    }
  }
}

shellLayout Shell identity "layout.shell" {
  region main
  place NoteBoard in main
}

navigation Routes identity "navigation.routes" {
  layout Shell
  start notes
  route notes at "/notes" view NoteBoard
}

target Local { persistence Store dialect sqlite }
`;
