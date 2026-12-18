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

There's nothing to set up. It works in the desktop app and in browsers based on Chromium 152 or newer. Elsewhere, including iOS and Android, the plugin does nothing.

## Limits

- Code isn't monospace, because a text box can only have one font.
- There are no syntax colors inside code blocks.
- Only lines that start with `>` are styled as quotes. A quote can't hold a code block.
- Very long drafts (over 50,000 characters or about 1,000 pieces of code) aren't styled.
- Text that Paseo fills in for you, like a prompt from history, can now and then stay plain until the next key or click.
- Paseo has no plugin API for styling the message box, so the plugin finds it by an internal marker. If a Paseo update changes that marker, code looks plain until the plugin is updated.

The plugin reads the text in the message box only to find code and quotes in it. It saves nothing and sends nothing over the network.
