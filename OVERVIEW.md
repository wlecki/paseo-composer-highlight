# Composer highlight

Styles code and quotes in Paseo's message box while you type:

- **Inline code** gets a background and its own color.
- **Code blocks** between ` ``` ` or `~~~` lines get a background, also before you close them.
- **Quotes**, lines that start with `>`, get muted text. Code in a quote keeps its style.
- **Backticks, fence lines and `>`** are dimmed.

Only the look changes. The agent gets exactly what you typed.

## How it works

The plugin finds code and quotes in the draft and colors them with CSS highlights, a browser feature that styles text without changing it. Typing, undo, paste and autocomplete work as before. Colors come from the current Paseo theme.

## Setup

There's nothing to set up. In Paseo 0.23, highlighting works in the Tiptap editor on desktop and in browsers that support CSS highlights. The older editor in Paseo 0.16 to 0.22 needs Chromium 152 or newer. The iOS and Android apps keep their usual styling.

## Limits

- Code keeps the font of the message box.
- There are no syntax colors inside code blocks.
- Only lines that start with `>` are styled as quotes. A quote can't hold a code block.
- Very long drafts aren't styled: over 50,000 characters, about 1,000 pieces of code, or a lot of code below thousands of lines. More styling would slow down typing.
- Before Paseo 0.23, a restored draft can stay plain until you type or select something.
- Paseo has no plugin API for styling the message box, so the plugin finds it by an internal marker. If a Paseo update changes that marker, code looks plain until the plugin is updated.

The plugin reads the text in the message box only to find code and quotes in it. It saves nothing and sends nothing over the network.
