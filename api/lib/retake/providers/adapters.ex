defmodule Retake.Providers.Adapters do
  @moduledoc """
  Maps the `adapter = "..."` names in `config/providers.toml` to modules. The
  built-in adapters are listed here; `config :retake, :adapters, %{"name" => Module}`
  adds or replaces entries (tests register their fakes this way).

  Only `Retake.Providers.Client` uses this; pipeline code must not (the boundary
  check bans `Retake.Providers.Adapters` in pipeline modules).
  """

  @builtin %{
    "command" => Retake.Providers.Adapters.Command,
    "elevenlabs" => Retake.Providers.Adapters.ElevenLabs,
    "openai_compatible" => Retake.Providers.Adapters.OpenAICompatible,
    "openai_compatible_speech" => Retake.Providers.Adapters.OpenAICompatibleSpeech,
    "openai_compatible_transcription" => Retake.Providers.Adapters.OpenAICompatibleTranscription,
    "pexels" => Retake.Providers.Adapters.Pexels,
    "pixabay" => Retake.Providers.Adapters.Pixabay,
    "cloudflare_workers_ai_image" => Retake.Providers.Adapters.CloudflareWorkersAIImage,
    "scene_engine" => Retake.Providers.Adapters.SceneEngine
  }

  @spec fetch(String.t()) :: {:ok, module()} | :error
  def fetch(name) do
    @builtin
    |> Map.merge(Application.get_env(:retake, :adapters, %{}))
    |> Map.fetch(name)
  end
end
