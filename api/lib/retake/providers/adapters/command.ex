defmodule Retake.Providers.Adapters.Command do
  @moduledoc """
  The `command` adapter: an LLM behind a command-line program, such as Claude Code (`claude -p`)
  or Codex (`codex exec`). It runs as a separate process, once for each request. The program gets
  the prompt on stdin and must write its reply, and only that, to stdout.

  Settings of the provider:

    * `command` (required): the program and its arguments, as a list. `{model}` in an argument
      becomes the provider's `model`.
    * `model`: also a part of the cache key and the provenance, so set it.
    * `timeout_ms` (default 300 000).
    * `api_key_env` (optional): one variable that the program may see. Without it, the program uses
      its own login.

  The request and the output are those of `Retake.Providers.Adapters.OpenAICompatible`.
  `response_schema` is not sent: the prompts describe the JSON, and the pipeline validates the reply.

  `normalize_request/2` adds the command, so a changed argument is a new request.

  The program runs in an empty folder, so it reads no project files. It gets no other secret of this
  process: only the variables in `@environment` (AGENTS.md rule 7).
  """

  @behaviour Retake.Providers.Adapter

  alias Retake.Providers.Provider

  @default_timeout 300_000
  @environment ~w(PATH HOME USER LOGNAME SHELL LANG LC_ALL TERM TMPDIR XDG_CONFIG_HOME
    XDG_DATA_HOME XDG_CACHE_HOME XDG_RUNTIME_DIR CLAUDE_CONFIG_DIR CODEX_HOME HTTP_PROXY HTTPS_PROXY
    NO_PROXY http_proxy https_proxy no_proxy SSL_CERT_FILE SSL_CERT_DIR NODE_EXTRA_CA_CERTS)

  # `timeout` stops the program: closing a port does not.
  @script ~S(seconds=$1; shift; exec timeout -k 10 "$seconds" "$@" <prompt.txt 2>errors.txt)

  @impl true
  def normalize_request(%Provider{} = provider, request) do
    case command(provider) do
      {:ok, command} -> Map.put(request, "command", command)
      {:error, _} -> request
    end
  end

  @impl true
  def call(%Provider{} = provider, api_key, request) do
    with {:ok, [program | _] = command} <- command(provider) do
      folder =
        Path.join(System.tmp_dir!(), "retake-command-#{System.unique_integer([:positive])}")

      File.mkdir_p!(folder)

      try do
        File.write!(Path.join(folder, "prompt.txt"), prompt(request["messages"]))
        seconds = max(div(provider.options["timeout_ms"] || @default_timeout, 1000), 1)

        {text, status} =
          System.cmd("sh", ["-c", @script, "retake", "#{seconds}" | command],
            cd: folder,
            env: environment(provider, api_key)
          )

        errors = File.read(Path.join(folder, "errors.txt"))
        reply(status, String.trim(text), errors, program, seconds, api_key)
      after
        File.rm_rf(folder)
      end
    end
  end

  defp command(%Provider{name: name, options: options}) do
    case options["command"] do
      [_ | _] = command ->
        if Enum.all?(command, &is_binary/1),
          do: {:ok, Enum.map(command, &String.replace(&1, "{model}", options["model"] || ""))},
          else: bad_command(name)

      _ ->
        bad_command(name)
    end
  end

  defp bad_command(name) do
    {:error,
     {:bad_provider_config,
      "provider #{inspect(name)} needs a command: a list of texts, the program first"}}
  end

  # A program has one input, so the roles become one text. A single conversation turn is enough:
  # a retry has the errors as its last message.
  defp prompt(messages), do: Enum.map_join(messages, "\n\n", & &1["content"])

  # Everything that is not in the list is unset (nil).
  defp environment(provider, api_key) do
    unset = for {name, _} <- System.get_env(), name not in @environment, do: {name, nil}
    if api_key, do: unset ++ [{provider.api_key_env, api_key}], else: unset
  end

  defp reply(0, "", _errors, program, _seconds, _key),
    do: {:error, {:command, "#{program} gave no reply"}}

  defp reply(0, text, _errors, _program, _seconds, _key),
    do: {:ok, {:json, %{"content" => text, "finish_reason" => "stop"}}, %{cost_usd: 0.0}}

  defp reply(status, _text, _errors, program, seconds, _key) when status in [124, 137],
    do: {:error, {:command, "#{program} did not answer in #{seconds} s"}}

  defp reply(127, _text, _errors, program, _seconds, _key),
    do: {:error, {:command, "#{program} was not found: is it installed and in PATH?"}}

  # Claude Code writes its errors to stdout, Codex to stderr.
  defp reply(status, text, errors, program, _seconds, key) do
    errors = with {:ok, errors} <- errors, do: String.trim(errors), else: (_ -> "")
    message = [errors, text] |> Enum.reject(&(&1 == "")) |> Enum.join("\n") |> redact(key)

    {:error,
     {:command, "#{program} stopped with status #{status}: #{String.slice(message, -300, 300)}"}}
  end

  defp redact(text, nil), do: text
  defp redact(text, key), do: String.replace(text, key, "[redacted]")
end
