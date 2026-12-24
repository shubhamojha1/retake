defmodule Retake.Pipeline.Motion do
  @moduledoc """
  A scene's design (`Retake.Pipeline.Storyboard`) and its voice-over become an animated clip, stored
  and ready to use as a spec asset. The clip is as long as the scene, and the template gets the
  times of the spoken words, so its parts can appear when the voice says them.

  One provider call for the `motion` capability, cached by the request: a scene is drawn again only
  when its design, its voice, the look or the engine changes.
  """

  alias Retake.Cache.Entry
  alias Retake.Format
  alias Retake.Providers.Client

  @doc """
  Draws `design` for `voice` (as `Retake.Pipeline.Voice.generate/3` returns it). `links` are the
  neighbours that this scene continues, from the storyboard.
  """
  @spec generate(Client.t(), map(), map(), Format.t(), map()) :: {:ok, map()} | {:error, term()}
  def generate(%Client{} = client, design, voice, format, links \\ %{}) do
    request = %{
      "template" => design["template"],
      "values" => Map.merge(design["values"], links),
      "format" => format,
      "duration_ms" => voice.duration_ms,
      "words" => words(voice.voiceover)
    }

    case Client.call(client, :motion, request) do
      {:ok, %Entry{result: {:asset, ref}} = entry, _outcome} ->
        {:ok, asset(entry, ref, format, voice.duration_ms)}

      {:ok, entry, _outcome} ->
        {:error, {:unexpected_motion_result, entry.result}}

      {:error, reason} ->
        {:error, reason}
    end
  end

  # From the time in the voice-over to the time in the scene.
  defp words(%{"offset_ms" => offset, "words" => words}) do
    for word <- words do
      %{
        "text" => word["text"],
        "startMs" => word["start_ms"] + offset,
        "endMs" => word["end_ms"] + offset
      }
    end
  end

  defp asset(entry, ref, format, duration) do
    {width, height} = Format.size(format)

    %{
      "kind" => "video",
      "uri" => ref.uri,
      "content_hash" => ref.content_hash,
      "media" => %{
        "width" => width,
        "height" => height,
        "duration_ms" => duration,
        "mime" => "video/mp4"
      },
      "provenance" => Entry.provenance(entry),
      "license" => %{"name" => "Made by Retake"}
    }
  end
end
