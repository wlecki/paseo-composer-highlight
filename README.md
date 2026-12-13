# Paseo composer highlight

A [Paseo](https://paseo.sh) plugin. Code in the message box gets its own style while you type:

![Inline code and a code block styled in the message box](images/composer.png)

- **Inline code**, like `` `npm test` ``, gets a background and its own color.
- **Code blocks** between ` ``` ` or `~~~` lines get a background, also before you close them.
- **Backticks and fence lines** are dimmed.

Only the look changes. The agent gets exactly what you typed. Colors come from your Paseo theme.

Works in the desktop app and in Chrome, Edge and other browsers based on Chromium 152 or newer. Elsewhere, including iOS and Android, the message box looks as usual. Needs Paseo 0.16 or newer.

## Limits

- Code isn't monospace. A text box can only have one font.
- There are no syntax colors inside code blocks.
- Very long drafts (over 50,000 characters or about 1,000 pieces of code) aren't styled.
- Text that Paseo fills in for you, like a prompt from history, can now and then stay plain until the next key or click.

## Install

```bash
paseo plugin install github:wlecki/paseo-composer-highlight
```

## License

MIT
