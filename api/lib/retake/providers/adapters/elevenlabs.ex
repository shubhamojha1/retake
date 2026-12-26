defmodule Retake.Providers.Adapters.ElevenLabs do
  @moduledoc """
  The `elevenlabs` adapter: text to speech with ElevenLabs, and the time of each word.

  Settings of the provider: `model` and `voice` (an ElevenLabs voice ID), both required;
  `stability`, `similarity_boost`, `style` and `speed` (sent only if they are set), `seed`,
  `sample_rate` (default 24000) and `timeout_ms`. `usd_per_1000_characters` is the price of
  your plan, for the budget; without it the cost is recorded as 0.

  The request is `%{"text" => "What the narrator says."}`. `normalize_request/2` adds the
  settings, so a change to one of them makes new audio.

  It uses the endpoint that returns the time of each character. The words come from it as
  `:details` (`%{"words" => [%{"text", "start_ms", "end_ms"}]}`), so no transcription is
  necessary, and a word is written as it is in the script. Audio tags such as `[whispering]`
  are not words. If a model returns no times, there are no `:details`.
  """

  @behaviour Retake.Providers.Adapter

  alias Retake.Providers.Adapters.Http
  alias Retake.Providers.Provider

  @default_url "https://api.elevenlabs.io/v1"
  @default_timeout 180_000
  @settings ~w(stability similarity_boost style speed)
  @rates [8000, 16_000, 22_050, 24_000, 32_000, 44_100, 48_000]

  @impl true
  def normalize_request(%Provider{options: options}, request) do
    options
    |> Map.take(["voice", "seed" | @settings])
    |> Map.put("sample_rate", options["sample_rate"] || 24_000)
    |> Map.merge(request)
  end

  @impl true
  def call(%Provider{} = provider, api_key, request) do
    with {:ok, model} <- setting(provider, "model"),
         {:ok, voice} <- voice(provider, request["voice"]),
         {:ok, rate} <- rate(request["sample_rate"]),
         {:ok, text} <- text(request["text"]) do
      base = String.trim_trailing(provider.options["base_url"] || @default_url, "/")

      [
        method: :post,
        url: "#{base}/text-to-speech/#{voice}/with-timestamps",
        params: [output_format: "wav_#{rate}"],
        headers: if(api_key, do: [{"xi-api-key", api_key}], else: []),
        json: body(model, text, request),
        receive_timeout: provider.options["timeout_ms"] || @default_timeout,
        retry: false
      ]
      |> Keyword.merge(Http.options(__MODULE__))
      |> Req.new()
      |> Req.request()
      |> handle(provider, text, api_key)
    end
  end

  defp setting(provider, name) do
    case provider.options[name] do
      value when is_binary(value) and value != "" -> {:ok, value}
      _ -> {:error, {:bad_provider_config, "provider #{inspect(provider.name)} needs a #{name}"}}
    end
  end

  # The voice is a part of the URL.
  defp voice(provider, voice) do
    if is_binary(voice) and voice =~ ~r/^[A-Za-z0-9]+$/,
      do: {:ok, voice},
      else:
        {:error,
         {:bad_provider_config,
          "provider #{inspect(provider.name)} needs a voice: the ID of an ElevenLabs voice, not its name"}}
  end

  defp rate(rate) when rate in @rates, do: {:ok, rate}

  defp rate(other),
    do:
      {:error,
       {:bad_provider_config,
        "sample_rate #{inspect(other)} is not one of #{Enum.join(@rates, ", ")}"}}

  defp text(text) when is_binary(text) do
    if String.trim(text) == "",
      do: {:error, {:bad_request, "text must not be blank"}},
      else: {:ok, text}
  end

  defp text(_other), do: {:error, {:bad_request, "the request needs text"}}

  defp body(model, text, request) do
    body = %{"text" => text, "model_id" => model}
    settings = Map.take(request, @settings)
    body = if settings == %{}, do: body, else: Map.put(body, "voice_settings", settings)
    if request["seed"], do: Map.put(body, "seed", request["seed"]), else: body
  end

  # --- response ---------------------------------------------------------------------

  defp handle(
         {:ok, %Req.Response{status: 200, body: %{"audio_base64" => audio} = body}},
         provider,
         text,
         _api_key
       )
       when is_binary(audio) do
    case Base.decode64(audio, ignore: :whitespace) do
      {:ok, <<"RIFF", _size::binary-size(4), "WAVE", _rest::binary>> = wav} ->
        characters = String.length(text)
        price = provider.options["usd_per_1000_characters"] || 0
        usage = %{cost_usd: characters * price / 1000, units: %{"characters" => characters}}

        case words(body["alignment"]) do
          [] -> {:ok, {:binary, wav, "wav"}, usage}
          words -> {:ok, {:binary, wav, "wav"}, Map.put(usage, :details, %{"words" => words})}
        end

      _ ->
        {:error, {:unexpected_response, "asked for a WAV file but the reply is not one"}}
    end
  end

  defp handle({:ok, %Req.Response{status: 200}}, _provider, _text, _api_key),
    do: {:error, {:unexpected_response, "the reply had no audio"}}

  # ElevenLabs puts the reason in `detail`.
  defp handle(
         {:ok, %Req.Response{status: status, body: %{"detail" => %{"message" => message}}}},
         _provider,
         _text,
         api_key
       )
       when is_binary(message),
       do: {:error, {:http, status, Http.message(%{"error" => message}, api_key)}}

  defp handle(other, _provider, _text, api_key), do: Http.failure(other, api_key)

  defp words(%{
         "characters" => characters,
         "character_start_times_seconds" => starts,
         "character_end_times_seconds" => ends
       })
       when is_list(characters) and is_list(starts) and is_list(ends) do
    [characters, starts, ends]
    |> Enum.zip()
    |> without_tags()
    |> Enum.chunk_by(fn {character, _, _} -> String.trim(character) == "" end)
    |> Enum.map(fn [{_, start, _} | _] = letters ->
      {_, _, stop} = List.last(letters)

      %{
        "text" => Enum.map_join(letters, &elem(&1, 0)),
        "start_ms" => round(start * 1000),
        "end_ms" => round(stop * 1000)
      }
    end)
    |> Enum.filter(&(&1["text"] =~ ~r/[\p{L}\p{N}]/u))
  end

  defp words(_none), do: []

  # `[whispering]` directs the voice: nobody says it. A `[` that never closes is text.
  defp without_tags([{"[", _, _} = open | rest]) do
    case Enum.split_while(rest, fn {character, _, _} -> character != "]" end) do
      {_tag, [_close | after_tag]} -> without_tags(after_tag)
      {_rest, []} -> [open | rest]
    end
  end

  defp without_tags([letter | rest]), do: [letter | without_tags(rest)]
  defp without_tags([]), do: []
end
