defmodule Mix.Tasks.Retake.Storyboard do
  @shortdoc "Writes the animated script and the scene plan for a topic with the configured LLM"

  @moduledoc """
  Runs the first two steps of an animated video for real: the script, then the storyboard. It shows
  the narration of each scene, the template that the LLM selected and its values. There is no voice
  and no drawing, so it is the quickest way to judge the decisions of a model.

      mix retake.storyboard "how a cache works"
      mix retake.storyboard --profile claude --format horizontal --seconds 30 "how a cache works"

  Options:

    * `--seconds N`       target length in seconds (default 45)
    * `--format NAME`     `vertical` (default) or `horizontal`
    * `--language CODE`, `--tone TEXT`, `--audience TEXT`
    * `--profile NAME`, `--config PATH` as for `mix help retake.script`
    * `--save DIR`        write one file for each scene, for `just shot <template> --input FILE`
    * `--json`            print the result as JSON

  A repeated request is answered from the cache.
  """

  use Mix.Task

  alias Retake.CLI
  alias Retake.Pipeline.{Script, Storyboard}
  alias Retake.Providers
  alias Retake.Providers.Client

  @switches [
    seconds: :integer,
    format: :string,
    language: :string,
    tone: :string,
    audience: :string,
    profile: :string,
    config: :string,
    save: :string,
    json: :boolean
  ]

  @impl Mix.Task
  def run(argv) do
    {opts, words, invalid} = OptionParser.parse(argv, strict: @switches)

    if invalid != [] or words == [] do
      Mix.raise(
        ~s|usage: mix retake.storyboard [options] "your topic"   (see mix help retake.storyboard)|
      )
    end

    Mix.Task.run("app.config")
    CLI.start_services()

    path = opts[:config] || CLI.default_config_path()

    case Client.from_file(path, profile: opts[:profile]) do
      {:ok, client} -> generate(client, Enum.join(words, " "), opts)
      {:error, reason} -> Mix.raise(CLI.describe(reason, path))
    end
  end

  defp generate(client, prompt, opts) do
    brief =
      for {key, value} <- [
            prompt: prompt,
            target_duration_ms: opts[:seconds] && opts[:seconds] * 1000,
            format: opts[:format],
            language: opts[:language],
            tone: opts[:tone],
            audience: opts[:audience]
          ],
          value != nil,
          into: %{},
          do: {key, value}

    {:ok, providers} = Providers.resolve(client.config, client.profile, :llm)
    names = Enum.map_join(providers, ", then ", & &1.name)
    unless opts[:json], do: Mix.shell().info("profile #{client.profile}, LLM: #{names}")

    with {:ok, brief} <- Script.normalize_brief(brief),
         {:ok, script} <- Script.generate(client, brief, animated: true),
         {:ok, script} <- Storyboard.generate(client, script, brief) do
      print(script, opts[:json])
      if opts[:save], do: save(script, brief.format, opts[:save])
    else
      {:error, reason} -> Mix.raise(CLI.describe(reason, nil))
    end
  end

  # --- output --------------------------------------------------------------------------

  defp print(script, true) do
    scenes = Enum.map(script.scenes, &Map.put(&1.design, "narration", &1.narration))

    %{"title" => script.title, "scenes" => scenes, "warnings" => script.warnings}
    |> Jason.encode!(pretty: true)
    |> Mix.shell().info()
  end

  defp print(script, _json) do
    shell = Mix.shell()
    shell.info("\n#{script.title}")

    for {scene, number} <- Enum.with_index(script.scenes, 1) do
      shell.info("\n#{number}. #{scene.narration}")
      shell.info("   template: #{scene.design["template"]}")

      for line <- String.split(Jason.encode!(scene.design["values"], pretty: true), "\n"),
          do: shell.info("   #{line}")
    end

    for warning <- script.warnings, do: shell.info("\nwarning: #{warning}")
  end

  # The real length and word times come from the voice. Without it: 2.5 words in each second.
  defp save(script, format, folder) do
    File.mkdir_p!(folder)

    for {scene, number} <- Enum.with_index(script.scenes, 1) do
      words = scene.narration |> String.split() |> length()

      input = %{
        "props" => Map.merge(scene.design["values"], scene.links),
        "durationMs" => max(round(words / 2.5 * 1000) + 800, 3000)
      }

      file = Path.expand(Path.join(folder, "#{number}-#{scene.design["template"]}.json"))
      File.write!(file, Jason.encode!(input, pretty: true))

      Mix.shell().info(
        "just shot #{scene.design["template"]} --format #{format} --preview --input #{file} " <>
          "-o #{Path.rootname(file)}.mp4"
      )
    end
  end
end
