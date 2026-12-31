# Paseo composer highlight

A [Paseo](https://paseo.sh) plugin. Code and quotes in the message box get their own style while you type:

![Inline code, a code block and a quote styled in the message box](images/listing-cover.png)

- **Inline code**, like `` `npm test` ``, gets a background and its own color.
- **Code blocks** between ` ``` ` or `~~~` lines get a background, also before you close them.
- **Quotes**, lines that start with `>`, get muted text. Code in a quote keeps its style.
- **Backticks, fence lines and `>`** are dimmed.

Only the look changes. The agent gets exactly what you typed. Colors come from your Paseo theme.

In Paseo 0.23, highlighting works in the Tiptap editor on desktop and in browsers that support CSS highlights. The older editor in Paseo 0.16 to 0.22 needs Chromium 152 or newer. The iOS and Android apps keep their usual styling.

## Limits

- Code keeps the font of the message box.
- There are no syntax colors inside code blocks.
- Only lines that start with `>` are styled as quotes. A quote can't hold a code block.
- Very long drafts aren't styled: over 50,000 characters, about 1,000 pieces of code, or a lot of code below thousands of lines. More styling would slow down typing.
- Before Paseo 0.23, a restored draft can stay plain until you type or select something.
- Paseo has no plugin API for styling the message box, so the plugin finds it by an internal marker. If a Paseo update changes that marker, code looks plain until the plugin is updated.

## Install

```bash
paseo plugin install github:wlecki/paseo-composer-highlight
```

## License

MIT
