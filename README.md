# Paseo composer highlight

A [Paseo](https://paseo.sh) plugin. Code and quotes in the message box get their own style while you type:

![Inline code, a code block and a quote styled in the message box](images/listing-cover.png)

- **Inline code**, like `` `npm test` ``, gets a background and its own color.
- **Code blocks** between ` ``` ` or `~~~` lines get a background, also before you close them.
- **Quotes**, lines that start with `>`, get muted text. Code in a quote keeps its style.
- **Backticks, fence lines and `>`** are dimmed.

Only the look changes. The agent gets exactly what you typed. Colors come from your Paseo theme.

Works in the desktop app and in Chrome, Edge and other browsers based on Chromium 152 or newer. In the iOS and Android apps and in other browsers, the message box looks as usual. Needs Paseo 0.16 or newer.

## Limits

- Code isn't monospace. A text box can only have one font.
- There are no syntax colors inside code blocks.
- Only lines that start with `>` are styled as quotes. A quote can't hold a code block.
- Very long drafts aren't styled: over 50,000 characters, about 1,000 pieces of code, or a lot of code below thousands of lines. More styling would slow down typing.
- Text that Paseo or another plugin puts in the box while you're not typing in it can stay plain until you next type or select something.
- Paseo has no plugin API for styling the message box, so the plugin finds it by an internal marker. If a Paseo update changes that marker, code looks plain until the plugin is updated.

## Install

```bash
paseo plugin install github:wlecki/paseo-composer-highlight
```

## License

MIT
