defmodule Retake.Providers.Adapters.SceneEngine do
  @moduledoc """
  The scene engine (`engine/`) as a provider for the `motion` capability. It runs on this computer
  as a separate process (AGENTS.md rule 8): no key, no network, no cost.

  Settings of the provider: `quality` ("draft", "standard" or "high", default "standard"), `fps`
  (default 30), `timeout_ms` (default: one minute, and 20 s for each second of the clip), `gpu` (true
  draws with the graphics card) and `jobs` (frames drawn at the same time, default 1). `gpu` is a part
  of the cache key, because its pictures can differ a little; `jobs` changes only the speed.

  `normalize_request/2` adds `engine`, a hash of the engine's source, templates and look
  (`config/look.json`). It is a part of the cache key, so a change to any of them draws the scenes
  again.

  The process gets only the environment variables it needs. API keys are not among them, because
  the engine can run code that a model wrote (rule 7).
  """

  @behaviour Retake.Providers.Adapter

  alias Retake.Providers.Provider

  @environment ~w(PATH HOME TMPDIR LANG FONTCONFIG_FILE PLAYWRIGHT_BROWSERS_PATH
                  RETAKE_GPU_LIBS GALLIUM_DRIVER MESA_D3D12_DEFAULT_ADAPTER_NAME)
  @sources ~w(src/**/*.ts parts/**/*.ts templates/* package-lock.json ../config/look.json)

  @impl true
  def normalize_request(%Provider{options: options}, request) do
    Map.merge(
      %{
        "quality" => options["quality"] || "standard",
        "fps" => options["fps"] || 30,
        "engine" => version()
      },
      if(options["gpu"] == true, do: Map.put(request, "gpu", true), else: request)
    )
  end

  @impl true
  def call(%Provider{} = provider, _api_key, %{"template" => template} = request) do
    folder = Path.join(System.tmp_dir!(), "retake-scene-#{System.unique_integer([:positive])}")
    input = Path.join(folder, "input.json")
    output = Path.join(folder, "clip.mp4")
    File.mkdir_p!(folder)

    try do
      File.write!(
        input,
        Jason.encode!(%{
          "props" => request["values"],
          "words" => request["words"],
          "durationMs" => request["duration_ms"]
        })
      )

      timeout = provider.options["timeout_ms"] || 60_000 + 20 * request["duration_ms"]

      arguments = [
        "src/cli.ts",
        template,
        "--input=#{input}",
        "--format=#{request["format"]}",
        "--quality=#{request["quality"]}",
        "--fps=#{request["fps"]}",
        "--output=#{output}",
        "--jobs=#{provider.options["jobs"] || 1}"
        | if(request["gpu"], do: ["--gpu"], else: [])
      ]

      with {:ok, frames} <- run(arguments, timeout),
           {:ok, bytes} <- File.read(output) do
        {:ok, {:binary, bytes, "mp4"}, %{cost_usd: 0.0, units: %{"frames" => frames}}}
      end
    after
      File.rm_rf(folder)
    end
  end

  # `env -i` starts it with an empty environment. `timeout` stops it, and with it Chromium and
  # FFmpeg: closing a port does not stop a process.
  defp run(arguments, timeout) do
    environment =
      for name <- @environment, value = System.get_env(name), do: "#{name}=#{value}"

    command =
      ["-i"] ++
        environment ++ ["timeout", "-k", "10", "#{div(timeout, 1000)}", "node"] ++ arguments

    case System.cmd("env", command, cd: engine_dir(), stderr_to_stdout: true) do
      {text, 0} -> {:ok, frames(text)}
      {_text, 124} -> {:error, {:engine, "the scene was not drawn in #{div(timeout, 1000)} s"}}
      {text, status} -> {:error, {:engine, message(text, status)}}
    end
  end

  defp frames(text) do
    case Regex.run(~r/^(\d+) frames/m, text) do
      [_, count] -> String.to_integer(count)
      nil -> 0
    end
  end

  defp message(text, status) do
    case Regex.run(~r/^error: (.+)$/m, text) do
      [_, message] -> message
      nil -> "the scene engine stopped with status #{status}: #{String.slice(text, -300, 300)}"
    end
  end

  defp version do
    @sources
    |> Enum.flat_map(&Path.wildcard(Path.join(engine_dir(), &1)))
    |> Enum.sort()
    |> Enum.reduce(:crypto.hash_init(:sha256), &:crypto.hash_update(&2, File.read!(&1)))
    |> :crypto.hash_final()
    |> Base.encode16(case: :lower)
    |> binary_part(0, 16)
  end

  defp engine_dir, do: Application.fetch_env!(:retake, :engine_dir)
end
