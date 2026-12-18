# Paseo composer highlight

A [Paseo](https://paseo.sh) plugin. Code and quotes in the message box get their own style while you type:

![Inline code and a code block styled in the message box](images/composer.png)

- **Inline code**, like `` `npm test` ``, gets a background and its own color.
- **Code blocks** between ` ``` ` or `~~~` lines get a background, also before you close them.
- **Quotes**, lines that start with `>`, get muted text. Code in a quote keeps its style.
- **Backticks, fence lines and `>`** are dimmed.

Only the look changes. The agent gets exactly what you typed. Colors come from your Paseo theme.

Works in the desktop app and in Chrome, Edge and other browsers based on Chromium 152 or newer. Elsewhere, including iOS and Android, the message box looks as usual. Needs Paseo 0.16 or newer.

## Limits

- Code isn't monospace. A text box can only have one font.
- There are no syntax colors inside code blocks.
- Only lines that start with `>` are styled as quotes. A quote can't hold a code block.
- Very long drafts (over 50,000 characters or about 1,000 pieces of code) aren't styled.
- Text that Paseo fills in for you, like a prompt from history, can now and then stay plain until the next key or click.
- Paseo has no plugin API for styling the message box, so the plugin finds it by an internal marker. If a Paseo update changes that marker, code looks plain until the plugin is updated.

## Install

```bash
paseo plugin install github:wlecki/paseo-composer-highlight
```

## License

MIT
