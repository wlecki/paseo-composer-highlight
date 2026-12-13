# Composer highlight

Styles code in Paseo's message box while you type:

- **Inline code** gets a background and its own color.
- **Code blocks** between ` ``` ` or `~~~` lines get a background, also before you close them.
- **Backticks and fence lines** are dimmed.

Only the look changes. The agent gets exactly what you typed.

## How it works

The plugin finds code in the draft and colors it with CSS highlights, a browser feature that styles text without changing it. Typing, undo, paste and autocomplete work as before. Colors come from the current Paseo theme.

## Setup

There's nothing to set up. It works in the desktop app and in browsers based on Chromium 152 or newer. Elsewhere, including iOS and Android, the plugin does nothing.

## Limits

- Code isn't monospace, because a text box can only have one font.
- There are no syntax colors inside code blocks.
- Very long drafts (over 50,000 characters or about 1,000 pieces of code) aren't styled.
- Text that Paseo fills in for you, like a prompt from history, can now and then stay plain until the next key or click.

The plugin reads the text in the message box only to find code in it. It saves nothing and sends nothing over the network.
